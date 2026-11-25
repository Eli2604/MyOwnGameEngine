import { test } from 'node:test';
import assert from 'node:assert/strict';
// The light the eyes see by (ai/perception.js ambientLight, sim/lights.js): the sky's by the time
// of day, the moon and the clouds; indoors less; the fires, lamps, torches, flares, headlights near;
// a lit room's windows; the flood lights out with the power. And what the dark does to sight: the
// naked eye sees far less, night vision keeps most of it, a flare gives it back.
import { createSimulation } from '../src/sim/createSimulation.js';
import { ambientLight, isDark, skyLightOf, lightK, perceive, senses, LIGHT, NIGHT_KIT } from '../src/ai/perception.js';
import { stepLights, fireLights, FIRE_SAMPLE, headlights } from '../src/sim/lights.js';
import { switchCabinet } from '../src/sim/surveil.js';

function open(time, weather = {}, objects = []) {
  const sim = createSimulation({
    world: { size: [40, 6, 30], h: 0.25, ground: 'concrete' },
    weather: { time, day: 180, windSpeed: 0, sky: true, ...weather },
    noFire: true,
    objects,
  });
  sim.step(sim.dt);
  return sim;
}
const run = (sim, s) => {
  for (let t = 0; t < s; t += sim.dt) sim.step(sim.dt);
};
const P = [20, 1.5, 15];

test('the light of the sky: day, night, the moon, the clouds; the old bug (the air temperature taken for the light) gone', () => {
  const day = open(13), night = open(1);
  const Ld = ambientLight(day.world, P), Ln = ambientLight(night.world, P);
  assert.ok(Ld.explicit && Ld.level > 0.9, `by day ${Ld.level}`);
  assert.ok(Ln.explicit && Ln.level < 0.12, `by night ${Ln.level}`);
  assert.ok(isDark(night.world) && !isDark(day.world));
  // (the world's air temperature is not its light: a frosty noon is light, a warm midnight dark)
  const frost = open(13, { ambient: -8 });
  assert.ok(!isDark(frost.world), 'a frosty noon is not dark');
  const warm = open(1, { ambient: 25 });
  assert.ok(isDark(warm.world), 'a warm midnight is dark');
  // the moon: full and high against none; the clouds hide it
  const moonlit = skyLightOf({ night: 1, moonDir: [0, 0.8, 0.6], moonIllumination: 1 });
  const moonless = skyLightOf({ night: 1, moonDir: [0, -0.5, 0.86], moonIllumination: 1 });
  const cloudy = skyLightOf({ night: 1, moonDir: [0, 0.8, 0.6], moonIllumination: 1 }, 1);
  assert.ok(moonlit > 0.07 && moonlit < 0.15, `full moon ${moonlit}`);
  assert.ok(moonless <= LIGHT.stars + 1e-9, `the moon down ${moonless}`);
  assert.ok(cloudy < moonlit / 3, `under cloud ${cloudy}`);
  assert.ok(lightK(moonlit) > 3 * lightK(cloudy) * 0.9 && lightK(moonlit) < 0.6, `the eye: moonlit ${lightK(moonlit).toFixed(2)}, overcast ${lightK(cloudy).toFixed(2)}`);
  // by day an overcast sky is still daylight to the eye; the night under cloud, darker than clear
  const over = open(13, { clouds: 1 });
  assert.ok(ambientLight(over.world, P).level >= 0.3, `overcast day ${ambientLight(over.world, P).level}`);
  const overN = open(1, { clouds: 1 });
  assert.ok(ambientLight(overN.world, P).level < Ln.level, 'an overcast night darker than a clear one');
  // underground: dark whatever the clock says
  const vault = open(13);
  vault.world.dark = true;
  run(vault, 0.1);
  assert.ok(ambientLight(vault.world, P).level < 0.01, 'underground');
});

test('the local lights: by a fire, a wall torch, a muzzle flash, headlights; a lit room, and its window seen from the dark', () => {
  const sim = open(1);
  const w = sim.world;
  const near = [10, 1, 10], far = [30, 1, 25];
  assert.ok(ambientLight(w, near).level < 0.12);
  // a fire (the burn pass's samples: ~200 burning voxels round (10, 0.5, 10))
  const s = [];
  for (let k = 0; k < 200 / FIRE_SAMPLE; k++) s.push(40 + (k % 5), 2 + (k % 3), 40 + ((k * 7) % 5));
  assert.equal(fireLights(w, s).length, 1);
  sim.fireSamples = s;
  stepLights(sim, 0, { force: true });
  const Lf = ambientLight(w, near).level;
  assert.ok(Lf >= 0.3, `by the fire ${Lf.toFixed(2)}`);
  assert.ok(ambientLight(w, far).level < 0.12, 'far from it: dark');
  sim.fireSamples = [];
  // a wall torch (a heater with a flame's light)
  w.heaters.push({ pos: [10, 2, 10], power: 1500, radius: 0.05, height: 0.35, light: true, label: 'torch', on: true });
  stepLights(sim, 0, { force: true });
  assert.ok(ambientLight(w, [11, 1.5, 10]).level >= 0.3, 'by the torch');
  w.heaters.pop();
  // a muzzle flash: for a moment
  w.events.push({ type: 'shot', pos: [30, 1.5, 25], end: [30, 1.5, 5], weapon: 'rifle', by: 'ai', time: w.time });
  stepLights(sim, 0, { force: true });
  assert.ok(ambientLight(w, [31, 1.5, 25]).level >= 0.3, 'lit by the flash');
  w.time += 1;
  stepLights(sim, 0, { force: true });
  assert.ok(ambientLight(w, [31, 1.5, 25]).level < 0.12, 'the flash gone');
  // headlights: a car with its engine running, by night
  w.cars = [{ x: 5, y: 0, z: 5, yaw: 0, running: true, spec: { length: 4 } }];
  stepLights(sim, 0, { force: true });
  assert.equal(w.carBeams.length, 1);
  const hb = headlights(w.cars[0]);
  assert.ok(ambientLight(w, [hb.from[0] + 12, 0.5, hb.from[2]]).level >= 0.3, 'in the headlights');
  w.cars = [];
  // a lit room (a lamp indoors) seen from the dark: in it light, beyond its wall dark, its window glows
  const room = {
    skyLight: skyLightOf({ night: 1 }), h: 0.25, ah: 1, anx: 20, any: 5, anz: 20,
    airIdx: (x, y, z) => x + 20 * (y + 5 * z),
    capped: new Uint8Array(20 * 5 * 20).map((_, a) => (a % 20 < 10 ? 1 : 0)), // (x < 10: under a roof)
    furniture: [{ lit: true, state: 'ok', lightAt: [6, 2.4, 10], def: { light: { range: 6 } } }],
    windows: [{ origin: [10, 1, 10], out: [1, 0, 0], params: { width: 1.2, height: 1.4 } }],
    events: [], heaters: [], time: 0,
  };
  stepLights({ world: room, sky: { night: 1 }, weather: {} }, 0, { force: true });
  const inRoom = ambientLight(room, [7, 1.5, 10]).level;
  const pastWall = ambientLight(room, [11.5, 1.5, 6]).level;
  const byWindow = ambientLight(room, [11, 1.7, 10]).level;
  assert.ok(inRoom >= 0.3, `in the lit room ${inRoom.toFixed(2)}`);
  assert.ok(byWindow > 2 * pastWall && byWindow >= 0.15, `outside the window ${byWindow.toFixed(2)}, by the wall ${pastWall.toFixed(2)}`);
  assert.ok(ambientLight(room, [18, 1.5, 18]).level < 0.05, 'the yard beyond: dark');
});

test('a power cut puts the flood lights out: the yard they lit is dark again', () => {
  const sim = open(1, {}, [
    { type: 'powerCabinet', params: { name: 'Cabinet A', feeds: 'yard', side: 'red' }, x: 4, z: 3 },
    { type: 'floodLight', params: { height: 5, tilt: 60, cone: 60, range: 20, when: 'always', group: 'yard' }, x: 20, z: 3 },
  ]);
  run(sim, 0.3);
  const w = sim.world;
  let spot = null;
  for (let x = 12; x <= 28 && !spot; x += 1) for (let z = 3; z <= 20 && !spot; z += 1) if (ambientLight(w, [x, 1, z]).level >= 0.3) spot = [x, 1, z];
  assert.ok(spot, 'a spot the flood light lights');
  switchCabinet(sim, 0, false);
  run(sim, 0.3);
  assert.ok(ambientLight(w, spot).level < 0.12, `the power off: dark (${ambientLight(w, spot).level})`);
});

test('a guard sees a man at 60 m by day, not at night without a light; night vision keeps it; a flare gives it back', () => {
  const day = open(13), night = open(1);
  const target = () => ({ p: [20, 0, 70], head: [20, 1.65, 70], id: 'man', speed: 1 });
  const watch = (w, guard, ctx = {}) => {
    const g = { p: [20, 0, 10], yaw: 0, guard: true, ...guard };
    const t = target();
    for (let k = 0; k < 200; k++) if (perceive(g, t, 0.05, { now: k * 0.05, world: w, darkCounts: true, prof: senses(g, 'guard'), los: () => true, ...ctx }).seen) return k * 0.05;
    return null;
  };
  const eyes = { sightRange: 120 };
  assert.ok(watch(day.world, eyes) !== null, 'by day: seen at 60 m');
  assert.equal(watch(night.world, eyes), null, 'by night, the naked eye: not at 60 m');
  assert.equal(senses({ kit: { nvg: true } }, 'guard').nightSight, NIGHT_KIT.nvg);
  assert.ok(watch(night.world, { ...eyes, kit: { nvg: true } }) !== null, 'night vision: seen');
  assert.ok(watch(night.world, { ...eyes, thermal: true }) !== null, 'thermals: seen');
  // an illumination flare over him (sim/signalFlares.js beams): seen again
  night.world.flareBeams = [{ from: [20, 60, 68], dir: [0, -1, 0], range: 250, cone: 1.5 }];
  assert.ok(ambientLight(night.world, [20, 1.65, 70]).level >= 0.3, 'under the flare: lit');
  assert.ok(watch(night.world, eyes) !== null, 'under the flare: seen');
  night.world.flareBeams = [];
  // his own torch on the man (a beam from him): seen at its range, not at 60 m
  const beam = { from: [20, 1.4, 10.5], dir: [0, 0, 1], range: 40, cone: 0.32 };
  assert.equal(watch(night.world, eyes, { beams: [beam] }), null, 'beyond his torch: not seen');
});

test('at night the guards on their rounds have their torches on; one with night vision, or by day, not', () => {
  const post = [{ type: 'enemy', params: { count: 2, patrol: 'area', patrolWidth: 4, patrolDepth: 4, spread: 1 }, x: 20, z: 15 }];
  const sim = open(1, {}, post);
  run(sim, 1);
  const gs = sim.world.enemies.filter((e) => e.guard);
  assert.ok(gs.length === 2, 'two guards');
  assert.ok(gs.every((g) => g.light), 'their lights wanted on');
  const nv = open(1, {}, post);
  run(nv, 0.1);
  const [a, b] = nv.world.enemies.filter((e) => e.guard);
  a.kit = { ...(a.kit ?? {}), nvg: true };
  for (const sq of nv.squads) sq.condT = 0; // (the next look at the gear: now)
  run(nv, 1);
  assert.ok(!a.light && b.light, 'the one with night vision keeps dark');
  const day = open(13, {}, post);
  run(day, 1);
  assert.ok(day.world.enemies.filter((e) => e.guard).every((g) => !g.light), 'by day: no lights');
});
