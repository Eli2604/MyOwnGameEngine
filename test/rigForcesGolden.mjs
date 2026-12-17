// FEAT-201 (PLAN3 GV): the hand-coded cases run as scenes, their results recorded: the dragon's walls (a charge
// through a garden wall, one stopped by a metre of concrete, a tail sweep, its weight coming down) and the close
// combat's strikes and kicks landing. test/rigForces.test.js runs the same scenes after they moved onto the rig
// files' contacts and force tracks and compares with test/fixtures/rigForcesGolden.json, recorded from the old code
// (`node test/rigForcesGolden.mjs --write` before the move).
import { writeFileSync } from 'node:fs';
import { createSimulation } from '../src/sim/createSimulation.js';
import { MATERIALS } from '../src/sim/materials.js';
import { F_FALLING } from '../src/sim/world.js';
import { slam } from '../src/ai/dragonWalls.js';
import { resolveClose } from '../src/ai/closeCombat.js';
import { landClose } from '../src/sim/closeCombat.js';

const r6 = (x) => (typeof x === 'number' ? +x.toPrecision(9) : x);
const round = (o) => JSON.parse(JSON.stringify(o, (k, v) => (typeof v === 'number' ? r6(v) : v)));
const run = (sim, until, each, dt = 0.05) => {
  let guard = 0;
  while (!until(sim.world) && guard++ < 4000) {
    sim.step(dt);
    each?.(sim.world);
  }
  return guard;
};
const ev = (w, type) => w.events.filter((e) => e.type === type);
/** What is built, a fingerprint: the voxels standing, their stuff, their cracks. */
function built(w) {
  let n = 0, h = 0, crack = 0;
  for (let k = 0; k < w.solidCount; k++) {
    const i = w.solids[k];
    if (w.owner[i] < 0 || w.flags[i] & F_FALLING) continue;
    n++;
    h = (h + w.mat[i] * ((i % 9973) + 1)) % 1e9;
    crack += w.crack[i] ?? 0;
  }
  return { n, h, crack };
}
const strip = (e) => {
  const { time, ...rest } = e;
  void time;
  return rest;
};

function yard({ route = '', length = 9, material = 'brick', thickness = 0.4, height = 3.2 } = {}) {
  return createSimulation({
    world: { size: [48, 10, 30], h: 0.4, ground: 'soil' },
    objects: [
      { type: 'dragon', params: { length, route, start: 'route' }, x: 8, z: 15, rotation: 90 },
      { type: 'wall', params: { length: 10, height, thickness, material }, x: 30, z: 15, rotation: 90 },
    ],
    noFire: true,
    rigidBodies: false,
  });
}

function charge(o) {
  const sim = yard(o);
  const w = sim.world, d = w.dragons[0];
  run(sim, (W) => ev(W, 'dragonRam').length > 0);
  const ram = strip(ev(w, 'dragonRam')[0]);
  const impacts = ev(w, 'impact').filter((e) => e.materials?.includes('scales')).map((e) => [e.energy, e.mass, e.speed]);
  for (let n = 0; n < 10; n++) sim.step(0.05);
  return round({ ram, lastRam: d.lastRam, health: d.health, speed: d.speed, dazed: d.dazed ?? 0, built: built(w), impacts });
}

function sweep() {
  const sim = createSimulation({
    world: { size: [48, 10, 30], h: 0.4, ground: 'soil' },
    objects: [
      { type: 'dragon', params: { route: '30,15 sweep; 14,15 rest', start: 'route' }, x: 8, z: 15, rotation: 90 },
      { type: 'wall', params: { length: 0.8, height: 2, thickness: 0.4, material: 'brick' }, x: 30, z: 15, rotation: 90 },
      { type: 'enemy', params: { count: 1, spread: 0.5, weapon: 'unarmed' }, x: 29.8, z: 13.8 },
      { type: 'enemy', params: { count: 1, spread: 0.5, weapon: 'unarmed', seed: 2 }, x: 29.8, z: 16.2 },
    ],
    noFire: true,
  });
  const w = sim.world, d = w.dragons[0];
  const men = w.enemies.slice(0, 2);
  run(sim, (W) => ev(W, 'dragonSweep').length > 0, () => {
    men.forEach((m, n) => {
      if (m.thrown || m.body || m.dead) return;
      m.p[0] = 29.8;
      m.p[2] = n ? 16.2 : 13.8;
    });
  });
  return round({ sweep: strip(ev(w, 'dragonSweep')[0]), lastSweep: d.lastSweep, health: d.health, men: men.map((m) => ({ health: m.health, thrown: !!m.thrown, v: m.thrown?.v ?? null })), built: built(w), flung: ev(w, 'flung').map((e) => e.cause) });
}

function slams() {
  const out = [];
  for (const [v, size] of [[2, undefined], [16, undefined], [9, 2.5]]) {
    const sim = createSimulation({ world: { size: [20, 10, 14], h: 0.4, ground: 'soil' }, objects: [{ type: 'dragon', params: {}, x: 4, z: 7 }, { type: 'wall', params: { length: 6, height: 2.8, thickness: 1, material: 'brick' }, x: 12, z: 7 }], noFire: true });
    const w = sim.world, d = w.dragons[0];
    sim.step(0.05);
    const ai = Object.values(sim).find((x) => x?.constructor?.name === 'DragonAI') ?? sim.dragonAI;
    const r = slam(ai, d, w, [12, 0.4 + 2.8, 7], v, 1, size);
    out.push(round({ v, size: size ?? null, r, built: built(w) }));
  }
  return out;
}

/** The close-combat moves landing on a man (every roll the attacker's), what they do to him. */
export const STRIKES = ['pushKick', 'stomp', 'forearmStrike', 'kickDisarm', 'sideKick', 'palmStrike', 'tornadoKick', 'martelo', 'rasteira', 'chainPunch', 'armada', 'meiaLua', 'crescentKick', 'dragonSweep', 'kick540', 'butterflyKick', 'hook360', 'wristLock'];
function strikes() {
  const out = {};
  for (const kind of STRIKES) {
    const sim = createSimulation({ world: { size: [16, 6, 12], h: 0.2, ground: 'soil' }, weather: { windSpeed: 0 }, objects: [{ type: 'enemy', params: { count: 2, patrol: 'wander' }, x: 8, z: 6 }], noFire: true });
    sim.step(sim.dt);
    const w = sim.world;
    const [a, b] = w.enemies;
    const y = sim.ai.floorAt(8, 6, 3) ?? 0;
    const d = kind === 'stomp' ? 0.7 : kind === 'chainPunch' || kind === 'wristLock' ? 0.6 : 1.0;
    Object.assign(a, { p: [8, y, 5], yaw: 0, stunnedUntil: 99, skills: ['strikes', 'kickTech', 'disarms', 'tricking', 'capoeiraKicks', 'palmStrikes', 'kungfuKicks', 'rasteira'] });
    Object.assign(b, { p: [8, y, 5 + d], yaw: Math.PI, weapon: kind.includes('isarm') || kind === 'forearmStrike' || kind === 'wristLock' ? 'knife' : 'fists', stunnedUntil: 99, ...(kind === 'stomp' ? { knockedUntil: w.time + 5, faceDown: false } : {}) });
    const n0 = w.events.length;
    const res = resolveClose(a, b, kind, d, { rand: () => 0, now: w.time });
    landClose(sim, a, b, res);
    const evs = w.events.slice(n0).filter((e) => e.type === 'impact' || e.type === 'close').map((e) => [e.type, e.energy ?? null, e.mass ?? null, e.speed ?? null, e.kind ?? null]);
    out[kind] = round({ hit: res.hit, part: res.part, v: res.v, health: b.health, injuries: (b.injuries ?? []).map((i) => [i.what, i.ais, i.part ?? i.region ?? null, i.v ?? null, i.kN ?? null]), thrown: b.thrown?.v ?? null, evs });
  }
  return out;
}

export function capture() {
  return {
    chargeThin: charge({ route: '30,15 charge; 42,15 rest', length: 14 }),
    chargeStout: charge({ route: '30,15 charge; 42,15 rest', material: 'concrete', thickness: 1 }),
    sweep: sweep(),
    slams: slams(),
    strikes: strikes(),
  };
}

if (process.argv.includes('--write')) {
  const G = capture();
  writeFileSync(new URL('./fixtures/rigForcesGolden.json', import.meta.url), JSON.stringify(G, null, 1) + '\n');
  console.log('written', Object.keys(G).join(', '));
} else if (process.argv[1]?.endsWith('rigForcesGolden.mjs')) {
  console.log(JSON.stringify(capture(), null, 1).slice(0, 4000));
}
