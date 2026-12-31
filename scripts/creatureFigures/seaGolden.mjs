// The sea life's poses (render/seaLife.js): a reef's schools, lone fish, a shark, octopuses, jellyfish, crabs and a ray
// stepped by the sim (sim/seaLife.js) and drawn by a renderer frame by frame; every mesh's place, every instance's
// matrix, the fishes' swim (aSwim) and the materials' wag, as numbers. Two renderers' (the code at a revision and now)
// compared to 1e-9, or now's written as the test's fixture (test/fixtures/seaPoseGolden.json: per mesh and frame its
// count, sums and first numbers).
//   node scripts/creatureFigures/seaGolden.mjs [rev]        compare the renderer at rev (default HEAD) with now
//   node scripts/creatureFigures/seaGolden.mjs --write       write the fixture from now
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { ROOT, repo, oldModule, compareDumps } from './lib.mjs';

/** The reef's sea life stepped `frames` frames, each drawn by renderer class R: → [frame → [mesh → numbers]]. probe(r, f), if given, looks at the renderer each frame. */
export async function seaPoses(R, frames = 40, probe) {
  const { reefTerrain } = await repo('src/world/gen/terrain/reef.js');
  const { createSimulation } = await repo('src/sim/createSimulation.js');
  const { stepSea } = await repo('src/sim/seaLife.js');
  const { seedSim, seedRandom } = await repo('src/sim/rng.js');
  seedSim(7);
  seedRandom(7);
  const sim = createSimulation({
    world: { size: [60, 12, 50], h: 0.4, ground: 'none' },
    weather: { windSpeed: 0 },
    noFire: true,
    objects: [
      { type: 'terrain', params: reefTerrain({ width: 60, depth: 50, seaLevel: 8.5, land: 10, shallows: 16, deep: 7.5, slope: 10, life: 0 }), x: 30, z: 25 },
      { type: 'seaLife', params: { width: 60, depth: 40, kind: 'reef' }, x: 30, z: 30 },
    ],
  });
  stepSea(sim, sim.dt);
  const r = new R(new THREE.Group());
  const out = [];
  const M = sim.world.marine;
  for (let f = 0; f < frames; f++) {
    sim.world.time += sim.dt;
    stepSea(sim, sim.dt);
    // (now and then a ray flapping, a crab scuttling, an octopus jetting, a lone fish darting: each act's pose)
    if (f === 10) {
      if (M.rays[0]) M.rays[0].anim = 'flap';
      if (M.crabs[0]) M.crabs[0].anim = 'scuttle';
      if (M.octopi[0]) M.octopi[0].anim = 'jet';
      if (M.octopi[1]) M.octopi[1].anim = 'crawl';
      if (M.fish[0]) M.fish[0].mode = 'dart';
      if (M.sharks[0]) M.sharks[0].anim = 'dash';
    }
    r.update(sim.world, sim.world.time, sim.dt, { x: 30, y: 5, z: 30 }, 0.4);
    const frame = [];
    r.group.updateMatrixWorld(true);
    probe?.(r, f);
    r.group.traverse((o) => {
      if (!o.isMesh) return;
      const nums = [o.visible ? 1 : 0, ...o.matrixWorld.elements];
      if (o.isInstancedMesh) {
        nums.push(o.count, ...o.instanceMatrix.array.subarray(0, o.count * 16));
        const sw = o.geometry.attributes.aSwim;
        if (sw) nums.push(...sw.array.subarray(0, o.count * 3));
      }
      // (a skinned one: its bones' places, FEAT-208: the octopus)
      if (o.isSkinnedMesh) for (const b of o.skeleton.bones) nums.push(...b.matrixWorld.elements);
      const U = o.material?.userData?.U;
      if (U) nums.push(U.uWag.value, U.uSeaT.value, U.uWave.value);
      if (o.material?.color) nums.push(o.material.color.r, o.material.color.g, o.material.color.b);
      frame.push(nums);
    });
    out.push(frame);
  }
  r.dispose();
  return out;
}

/** A pose list summarized for the fixture: every 4th frame, per mesh its length, sum, weighted sum and the instances' first numbers (12 digits). */
const r12 = (v) => +v.toPrecision(12);
export const summary = (P) => P.filter((_, i) => i % 4 === 3).map((fr) => fr.map((a) => [a.length, a.reduce((s, v) => s + v, 0), a.reduce((s, v, i) => s + v * ((i % 97) + 1), 0), ...a.slice(17, 23)].map(r12)));

if (process.argv[1]?.endsWith('seaGolden.mjs')) {
  const N = await repo('src/render/seaLife.js');
  const now = await seaPoses(N.SeaLifeRenderer);
  if (process.argv.includes('--write')) {
    const f = join(ROOT, 'test/fixtures/seaPoseGolden.json');
    writeFileSync(f, JSON.stringify({ note: 'render/seaLife.js poses of a reef, 40 frames (scripts/creatureFigures/seaGolden.mjs)', frames: summary(now) }) + '\n');
    console.log('wrote', f);
  } else {
    const rev = process.argv[2] ?? 'HEAD';
    const O = await oldModule(rev, 'src/render/seaLife.js');
    const old = await seaPoses(O.SeaLifeRenderer);
    if (old.length !== now.length) throw new Error('frames differ');
    let worst = 0, meshes = 0;
    old.forEach((fr, i) => {
      if (fr.length !== now[i].length) throw new Error(`frame ${i}: ${fr.length} meshes vs ${now[i].length}`);
      fr.forEach((a, j) => ((worst = Math.max(worst, compareDumps(a, now[i][j], `frame ${i} mesh ${j}`, 1e-9))), meshes++));
    });
    console.log(`sea poses: ${old.length} frames, ${meshes} meshes compared with ${rev}, worst difference ${worst}`);
  }
}
