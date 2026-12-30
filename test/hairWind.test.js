// WP-HAIRWIND (round 330, FEAT-374): human.html's wind is the world's. &wind=<m/s>[,<heading>[,<gusts>]] and the controls' Wind
// group (speed, direction, gusts) set it; each frame ui/humanWind.js blows it through sim/wind.js figureWind (the weather's 2 m wind,
// its gusts over time by gustAt, the gust share by gustShare), as the scenes' men are blown (render/bodyWeatherFx.js), onto the
// view's wind (render/furShade.js FUR_WIND) that his hair's chains (sim/hairSwing.js), his shells, cards and beard (FurSpring),
// his body hair (operator/bodyHairFig.js bodyHairFlow) and his clothes (sim/clothDrape.js LiveCloth) read. Still air: no change.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { windOf, windVector, HUMAN_POSE } from '../src/ui/humanPose.js';
import { windDirOf, windSettings, pageWeather, pageWindAt, humanWind, windGroup } from '../src/ui/humanWind.js';
import { windAt, weatherWind, gustAt, gustShare, gustiness, figureWind, WIND } from '../src/sim/wind.js';
import { FUR_WIND, setFurWind, FurSpring } from '../src/render/furShade.js';
import { HairSwing, swingParams } from '../src/sim/hairSwing.js';
import { templateGarment } from '../src/sim/clothPattern.js';
import { drapeGarment, LiveCloth, bodyCapsules } from '../src/sim/clothDrape.js';
import { bodyHairFlow } from '../src/operator/bodyHairFig.js';
import { sampleEnv } from '../src/sim/bodyWeather.js';

const q = (s) => new URLSearchParams(s);
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

/** A fake document: enough for windGroup's elements. */
const fakeDoc = () => ({
  createElement: (tag) => ({ tag, children: [], dataset: {}, style: {}, append(...c) { this.children.push(...c); } }),
});
const all = (el, out = []) => (out.push(el), (el.children ?? []).forEach((c) => all(c, out)), out);

test('&wind=: speed, heading and gusts read (comma-separated); the heading made the world\'s windDir', () => {
  assert.equal(windOf(q('')), null);
  assert.equal(windOf(q('wind=calm')), null);
  const W = windOf(q('wind=8,270'));
  assert.equal(W.speed, 8);
  assert.equal(W.heading, 270);
  assert.equal(W.gust, HUMAN_POSE.wind.gust, 'gusts left out: the default (a steady weather\'s)');
  assert.equal(windOf(q('wind=12,90,1')).gust, 1);
  assert.equal(windOf(q('wind=999')).speed, HUMAN_POSE.wind.max);
  // (the lab's heading: 0 from his face to his back (towards -z), 90 from his right to his left (towards +x); the world's windDir
  // 0 towards +x, 90 towards +z: windDir = heading - 90)
  assert.equal(windDirOf(90), 0);
  assert.equal(windDirOf(0), 270);
  assert.equal(windDirOf(180), 90);
  assert.equal(windDirOf(270), 180);
  for (const h of [0, 45, 90, 135, 180, 270, 315]) {
    const v = weatherWind({ windSpeed: 6, windDir: windDirOf(h) });
    const u = windVector(6, h);
    assert.ok(near(v[0], u[0], 1e-9) && near(v[2], u[2], 1e-9), `heading ${h}: the world's vector the lab's`);
  }
  const S = windSettings(-3, 400, 7);
  assert.deepEqual(S, { speed: 0, heading: 40, gusts: 1 });
  assert.deepEqual(windSettings(5, '', null, { heading: 30, gusts: 0.2 }), { speed: 5, heading: 30, gusts: 0.2 }, 'left out: kept');
  assert.deepEqual(pageWeather({ speed: 8, heading: 270, gusts: 0.5 }), { windSpeed: 8, windDir: 180, gusts: 0.5 });
});

test('the same wind as the world\'s function for the same settings, gusts varying over time', () => {
  for (const [speed, heading, gusts] of [[8, 270, 0.5], [12, 90, 1], [3, 0, 0], [20, 135, 0.3]]) {
    const S = { speed, heading, gusts }, W = pageWeather(S);
    for (const t of [0, 1.7, 5, 33.3]) {
      const a = pageWindAt(S, t);
      // (the scenes' wind at 2 m over open ground with its gusts, the weather's only: sim/wind.js windAt)
      const b = windAt({ weather: W, world: { time: t } }, 0, 2, 0, {}, { gusts: true, air: false });
      assert.ok(near(a[0], b.vx, 1e-9) && near(a[2], b.vz, 1e-9) && a[1] === 0, `${speed} m/s at ${heading}°, t ${t}: ${a} vs ${b.vx}, ${b.vz}`);
      assert.ok(near(a[3], gustShare(W)), 'the gust share the world\'s');
      assert.deepEqual(a, figureWind(W, t, 0, 0));
    }
  }
  // gusts over time: none at gusts 0, more at 1 than at 0.5
  const spread = (g) => {
    let lo = Infinity, hi = -Infinity;
    for (let t = 0; t < 60; t += 0.25) {
      const s = Math.hypot(...pageWindAt({ speed: 10, heading: 90, gusts: g }, t).slice(0, 3));
      (lo = Math.min(lo, s)), (hi = Math.max(hi, s));
    }
    return hi - lo;
  };
  assert.ok(spread(0) < 1e-9, 'no gusts: steady');
  assert.ok(spread(0.5) > 0.5 && spread(1) > spread(0.5) * 1.5, `gusts ${spread(0.5)} and ${spread(1)} m/s`);
  // a weather without its own gusts: as it always was (± 15 %, ± 30 % changeable; the share by the wind's speed)
  assert.equal(gustiness({}), WIND.gusts.steady);
  assert.equal(gustiness({ vary: 'changeable' }), WIND.gusts.changeable);
  assert.ok(near(WIND.gusts.amp * WIND.gusts.steady, 0.15) && near(WIND.gusts.amp * WIND.gusts.changeable, 0.3));
  assert.ok(near(gustShare({ windSpeed: 7 }), Math.min(1, 7 / 14) * 0.6));
  assert.ok(near(gustShare({ windSpeed: 7, gusts: WIND.gusts.steady }), gustShare({ windSpeed: 7 })), 'gusts 0.5: a steady weather\'s');
  assert.ok(near(gustAt({ windSpeed: 5, windDir: 20 }, 3, 1, 2), gustAt({ windSpeed: 5, windDir: 20, gusts: 0.5 }, 3, 1, 2)));
  // the scenes' men: the same share (sim/bodyWeather.js sampleEnv), the same gusts put on each frame (render/bodyWeatherFx.js)
  const env = sampleEnv(null, { windSpeed: 9, windDir: 40 }, [0, 0, 0]);
  assert.ok(near(env.gust, gustShare({ windSpeed: 9, windDir: 40 }, Math.hypot(env.wind[0], env.wind[1]))));
  assert.equal(env.fromAir, false);
  assert.match(read('src/render/bodyWeatherFx.js'), /windOnFigure\(f, st, dt, this\.t, [^\n]*gustAt\(weather, /);
});

test('humanWind: set and step put the wind on the view\'s wind; still air all zero', () => {
  const got = [];
  const hw = humanWind({ set: (...a) => got.push(a) });
  assert.deepEqual(hw.now, { speed: 0, heading: HUMAN_POSE.wind.heading, gusts: HUMAN_POSE.wind.gust });
  hw.step(2);
  assert.deepEqual(got.at(-1), [0, 0, 0, 0], 'still air: nothing');
  hw.set(12, 90, 0.5);
  const [x, z, g, y] = got.at(-1);
  const a = pageWindAt({ speed: 12, heading: 90, gusts: 0.5 }, 2);
  assert.ok(near(x, a[0]) && near(z, a[2]) && near(g, a[3]) && y === 0);
  assert.ok(x > 10 && Math.abs(z) < 1e-9, 'heading 90: from his right to his left, +x');
  hw.step(7);
  assert.ok(near(got.at(-1)[0], pageWindAt(hw.now, 7)[0]), 'each frame: its gusts then');
  // the default: render/furShade.js setFurWind
  const real = humanWind();
  real.set(10, 0, 0);
  assert.ok(near(FUR_WIND.value.z, -10, 1e-9) && near(FUR_WIND.value.x, 0, 1e-9), 'heading 0: from his face to his back');
  real.set(0);
  assert.deepEqual(FUR_WIND.value.toArray(), [0, 0, 0, 0]);
});

test('the Wind group: speed, direction and gusts sliders set the wind', () => {
  const got = [];
  const hw = humanWind({ set: (...a) => got.push(a) });
  const box = windGroup(hw, fakeDoc());
  const els = all(box);
  const by = (id) => els.find((e) => e.dataset?.id === id);
  const [sp, hd, gu] = ['faceWind', 'faceWindHeading', 'faceWindGust'].map(by);
  assert.ok(sp && hd && gu, 'the three sliders');
  assert.ok(els.some((e) => e.textContent === 'Wind'), 'its title');
  assert.equal(+sp.max, HUMAN_POSE.wind.max);
  assert.equal(+hd.step, HUMAN_POSE.wind.headingStep);
  assert.equal(+gu.max, 1);
  sp.value = '12';
  sp.oninput();
  assert.equal(hw.now.speed, 12);
  hd.value = '270';
  hd.oninput();
  assert.equal(hw.now.heading, 270);
  gu.value = '1';
  gu.oninput();
  assert.equal(hw.now.gusts, 1);
  const [x, z] = got.at(-1);
  assert.ok(x < -9 && Math.abs(z) < 1e-9, `270: from his left to his right: ${x}`);
  assert.ok(box.inputs.speed === sp, 'its inputs kept');
  sp.value = '0';
  sp.oninput();
  assert.deepEqual(got.at(-1), [0, 0, 0, 0], 'speed 0: still air');
});

test('his hair, beard, body hair and clothes take it; still air changes nothing', () => {
  const W12 = pageWindAt({ speed: 12, heading: 90, gusts: 0.5 }, 1);
  // the hair's chains (sim/hairSwing.js: what operator/hairGroom.js swingEnv hands them from FUR_WIND)
  const I = new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  const S0 = new HairSwing(4), S1 = new HairSwing(4);
  S0.begin(1 / 60, I, [0, 0, 0, 0], swingParams('ponytail'));
  S1.begin(1 / 60, I, W12, swingParams('ponytail'));
  assert.deepEqual(S0.wind, [0, 0, 0], 'still air: no wind on the chains');
  assert.ok(S1.wind[0] > 5, `the chains blown: ${S1.wind}`);
  // the shells (short hair, stubble), the cards and the beard's cards: his groom's spring (render/furShade.js FurSpring)
  const P = new THREE.Vector3(0, 1.7, 0);
  const still = new FurSpring(), blown = new FurSpring();
  setFurWind(0, 0, 0);
  for (let k = 0; k < 60; k++) still.update(P, 1 / 30);
  assert.ok(still.o.length() < 1e-12, 'still air and still him: no sway');
  setFurWind(W12[0], W12[2], W12[3], W12[1]);
  for (let k = 0; k < 60; k++) blown.update(P, 1 / 30);
  assert.ok(blown.o.x > 0.3, `the shells and cards bent downwind: ${blown.o.x}`);
  // his body hair's cards (operator/bodyHairFig.js bodyHairFlow)
  const fig = { group: new THREE.Group(), windLocal: null };
  const H = { uFlow: { value: new THREE.Vector3() }, uTime: { value: 0 } };
  const St = {};
  for (let k = 0; k < 60; k++) bodyHairFlow(fig, St, H, 1 / 30);
  assert.ok(H.uFlow.value.x > 0.3, `the body hair bent downwind: ${H.uFlow.value.x}`);
  setFurWind(0, 0, 0);
  const H0 = { uFlow: { value: new THREE.Vector3() }, uTime: { value: 0 } };
  for (let k = 0; k < 60; k++) bodyHairFlow(fig, {}, H0, 1 / 30);
  assert.ok(H0.uFlow.value.length() < 1e-12, 'still air: no bend');
  // his clothes (sim/clothDrape.js LiveCloth: operator/clothFigure.js and garmentWear.js hand it FUR_WIND)
  const D = drapeGarment(templateGarment('cloak'));
  const caps = bodyCapsules().map((c) => ({ a: c.a, b: c.b, r: c.r }));
  // (from his face to his back, heading 0: the cape blown back, as test/clothPattern.test.js has it)
  const Wf = pageWindAt({ speed: 12, heading: 0, gusts: 0.5 }, 1);
  const a = new LiveCloth(D), b = new LiveCloth(D), c = new LiveCloth(D);
  for (let k = 0; k < 60; k++) {
    a.step(1 / 30, D.pos, caps, [0, 0, 0, 0], { iters: 4 });
    b.step(1 / 30, D.pos, caps, [0, 0, 0, 0], { iters: 4 });
    c.step(1 / 30, D.pos, caps, Wf, { iters: 4 });
  }
  assert.deepEqual(Array.from(a.pos), Array.from(b.pos), 'still air: the same every time');
  let dz = 0;
  for (let i = 0; i < D.n; i++) dz += c.pos[i * 3 + 2] - a.pos[i * 3 + 2];
  assert.ok(dz / Math.max(1, c.active) < -0.01, `the cloak blown back: ${dz / c.active} m`);
});

test('human.html, the docs and the plan', () => {
  const html = read('human.html');
  assert.match(html, /import \{ humanWind, windGroup \} from '\.\/src\/ui\/humanWind\.js'/);
  assert.match(html, /windHW\.step\(clock\.getElapsed\(\)\)/, 'each frame');
  assert.match(html, /rpBody\.append\(windGroup\(windHW\)/, 'the controls\' Wind group');
  assert.match(html, /&wind=8,270/);
  assert.match(read('docs/engine/people/hair-and-faces.md'), /WP-HAIRWIND/);
  assert.match(read('src/files/rules/wind.json'), /"gusts"/);
  assert.match(read('src/operator/hairGroom.js'), /this\.fig\.windLocal \?\? FUR_WIND\.value/, 'the chains read the view\'s wind');
  assert.match(read('src/operator/clothFigure.js'), /fig\.windLocal \?\? FUR_WIND\.value/, 'the clothes too');
});

test('the user check of WP-HAIRWIND', async () => {
  const { CHECKS } = await import('../scripts/planChecks.data.mjs');
  const c = (CHECKS['FEAT-374'] ?? []).filter((x) => x.wp === 'WP-HAIRWIND');
  assert.ok(c.length >= 1);
  assert.ok(c.every((x) => x.state === 'waiting' && /\/human\.html\?[^ ]*wind=/.test(x.link)));
});
