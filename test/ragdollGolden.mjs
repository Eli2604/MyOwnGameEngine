// FEAT-203 (PLAN3 HB): the ragdolls the code built (physics/dragonRagdoll.js, physics/ragdoll.js humanRagdollSpec)
// run as falls, their results recorded: the dragon shot down in flight and killed on the ground (two sizes, two
// ages), the human falling from a lean (as test/rigid.test.js) and thrown by the sim (sim/bodyRagdoll.js).
// test/ragdollGolden.test.js runs the same after the specs moved into the rig files' `ragdoll` sections and
// compares with test/fixtures/ragdollGolden.json, recorded from the old code (`node test/ragdollGolden.mjs --write`
// before the move).
import { writeFileSync } from 'node:fs';
import { createSimulation } from '../src/sim/createSimulation.js';
import { PhysicsWorld, VoxelGridCollider } from '../src/physics/index.js';
import { createRagdoll } from '../src/physics/ragdoll.js';
import { qaxis, qrot } from '../src/physics/math.js';
import { seedRandom } from '../src/sim/rng.js';

const floorCollider = (h = 0.1, n = 60) => new VoxelGridCollider({ h, nx: n, ny: 30, nz: n, solid: (x, y) => y === 0, material: () => 0 });
const r6 = (x) => (typeof x === 'number' ? +x.toPrecision(9) : x);
export const round = (o) => JSON.parse(JSON.stringify(o, (k, v) => (typeof v === 'number' ? r6(v) : v)));

const bodiesOf = (R) => Object.entries(R.bodies).map(([name, b]) => ({ name, mass: b.mass, pos: b.pos.slice(), quat: b.quat.slice() }));

/** The dragon killed: in flight (start 'fly') or on the ground; its ragdoll's masses, start and where it ends. */
function dragon(o = {}) {
  // (the simulation's random stream, src/sim/rng.js simRandom, is seeded from Math.random when that module loads,
  // before any test could seed Math.random: unseeded, a dragon on the ground draws its idle timer and tongue flicks
  // differently every run and its head may have turned by the time it dies. Seeded here, each case the same every
  // run, whatever ran before it.)
  const rng = seedRandom(1);
  try {
    return dragonRun(o);
  } finally {
    rng.restore();
  }
}

function dragonRun({ start = 'fly', length = 9, age = undefined, steps = 140 } = {}) {
  const sim = createSimulation({ world: { size: [60, 8, 40], h: 0.4, ground: 'soil' }, objects: [{ type: 'dragon', params: { ...(start ? { start } : {}), length, ...(age ? { age } : {}) }, x: 15, z: 20, rotation: 90 }], noFire: true, rigidBodies: true });
  const w = sim.world;
  // (the flight before it is killed held level, as it was recorded: the world's flyers' lift (sim/flyerLift.js,
  // FEAT-201) bobs a dragon some decimetres with its wings' beat, which would move the ragdoll's start; that
  // flight is test/flyerLift's, this file's the ragdoll's masses, joints and fall. Dead, the lift is off anyway.)
  w.flyerLift = false;
  const d = w.dragons[0];
  for (let i = 0; i < 20; i++) sim.step(0.05);
  d.health = 0;
  sim.step(0.05);
  const R = d.ragdoll;
  const at0 = bodiesOf(R);
  const pose0 = { spine: d.spine.map((p) => p.slice()), rolls: d.rolls.slice() };
  let crash = null;
  for (let i = 0; i < steps; i++) {
    sim.step(0.05);
    if (crash === null && d.mode === 'dead') crash = i;
  }
  return round({
    k: d.k, age: d.age ?? null, mass: Object.values(R.bodies).reduce((s, b) => s + b.mass, 0),
    joints: R.joints.map((j) => [j.type, j.lower ?? null, j.upper ?? null, j.cone ?? null, j.twist ?? null]),
    at0, pose0, crash, mode: d.mode, rest: R.atRest(),
    end: bodiesOf(R),
    pose: { spine: d.spine, rolls: d.rolls, head: d.head, mouth: d.mouth, legs: d.ragLegs, wing: d.ragWing, yaw: d.yaw },
  });
}

/** The human: from a lean onto a floor (as test/rigid.test.js), with a push; his bones after 2 s and at rest. */
async function human() {
  const { REST } = await import('../src/sim/bodyRagdoll.js');
  const { BODY_SPEC } = await import('../src/sim/bodyRagdoll.js');
  const w = new PhysicsWorld({ collider: floorCollider(0.1, 60) });
  const q = qaxis([], [1, 0, 0.3], 0.25);
  const rd = createRagdoll(w, BODY_SPEC, { pose: (b) => { const p = qrot([], q, REST[b]); return { position: [p[0] + 3, p[1] + 0.2, p[2] + 3], quaternion: q }; }, velocity: [0.6, 0, 1.2] });
  rd.applyImpulse('spine', [0, 0, 60], null);
  const at0 = bodiesOf(rd);
  const joints = rd.joints.map((j) => [j.type, j.lower ?? null, j.upper ?? null, j.cone ?? null, j.twist ?? null]);
  for (let i = 0; i < 120; i++) w.step(1 / 60);
  const mid = [...rd.bones()].map(([k, v]) => [k, v.position, v.quaternion]);
  for (let i = 0; i < 240; i++) w.step(1 / 60);
  return round({ mass: Object.values(rd.bodies).reduce((s, b) => s + b.mass, 0), joints, at0, mid, end: [...rd.bones()].map(([k, v]) => [k, v.position, v.quaternion]), rest: rd.atRest() });
}

export async function capture() {
  return {
    dragonFly: dragon({ start: 'fly' }),
    dragonGround: dragon({ start: null, steps: 80 }),
    dragonBigOld: dragon({ start: 'fly', length: 13, age: 'ancient' }),
    dragonYoung: dragon({ start: 'fly', length: 6, age: 'young', steps: 100 }),
    human: await human(),
  };
}

if (process.argv.includes('--write')) {
  const G = await capture();
  writeFileSync(new URL('./fixtures/ragdollGolden.json', import.meta.url), JSON.stringify(G, null, 1) + '\n');
  console.log('written', Object.keys(G).join(', '));
} else if (process.argv[1]?.endsWith('ragdollGolden.mjs')) {
  const G = await capture();
  for (const [k, v] of Object.entries(G)) console.log(k, v.mass, v.crash ?? '', v.mode ?? '', v.rest);
}
