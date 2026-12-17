// FEAT-203: the ragdolls' physics cost per step (ms), the dragon's and the human's (`node test/ragdollBench.mjs`).
import { performance } from 'node:perf_hooks';
import { createSimulation } from '../src/sim/createSimulation.js';
import { PhysicsWorld, VoxelGridCollider } from '../src/physics/index.js';
import { createRagdoll } from '../src/physics/ragdoll.js';
import { qaxis, qrot } from '../src/physics/math.js';

function dragon() {
  const sim = createSimulation({ world: { size: [60, 8, 40], h: 0.4, ground: 'soil' }, objects: [{ type: 'dragon', params: { start: 'fly' }, x: 15, z: 20, rotation: 90 }], noFire: true, rigidBodies: true });
  const d = sim.world.dragons[0];
  for (let i = 0; i < 20; i++) sim.step(0.05);
  d.health = 0;
  sim.step(0.05);
  const P = sim.rigid.physics;
  const orig = P.step.bind(P);
  let t = 0, n = 0;
  P.step = (dt) => { const t0 = performance.now(); const r = orig(dt); t += performance.now() - t0; n++; return r; };
  for (let i = 0; i < 60; i++) sim.step(0.05);
  return { physicsMsPerStep: t / n, steps: n };
}
async function human(N = 20) {
  const { REST, BODY_SPEC } = await import('../src/sim/bodyRagdoll.js');
  const w = new PhysicsWorld({ collider: new VoxelGridCollider({ h: 0.1, nx: 120, ny: 30, nz: 120, solid: (x, y) => y === 0, material: () => 0 }) });
  const q = qaxis([], [1, 0, 0.3], 0.25);
  for (let k = 0; k < N; k++) createRagdoll(w, BODY_SPEC, { pose: (b) => { const p = qrot([], q, REST[b]); return { position: [p[0] + 1 + (k % 5) * 2, p[1] + 0.2, p[2] + 1 + Math.floor(k / 5) * 2], quaternion: q }; }, velocity: [0.6, 0, 1.2] });
  const t0 = performance.now();
  for (let i = 0; i < 120; i++) w.step(1 / 60);
  return { men: N, msPerStep: (performance.now() - t0) / 120 };
}
const r = { dragon: dragon(), human: await human() };
console.log(JSON.stringify(r));
