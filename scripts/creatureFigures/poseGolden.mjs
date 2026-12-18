// The creatures' poses with their numbers in their rig files' tuning (PLAN3 GY part 5) against the code with its
// numbers inline: each kind built and posed through a run of acts and speeds (every gait), every node's place, turn,
// scale and showing as numbers, frame by frame. Two codes compared to 1e-9, or now's written as the test's fixture
// (test/fixtures/poseGolden.json: per creature and frame its count, sums and first numbers).
//   node scripts/creatureFigures/poseGolden.mjs [rev]       compare the code at rev (default eb394ad9) with now
//   node scripts/creatureFigures/poseGolden.mjs --write      write the fixture from now
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, repo, oldModule, compareDumps } from './lib.mjs';

const SIB = ['src/render/animals.js', 'src/render/beasts.js', 'src/render/dogs.js', 'src/sim/animals.js'];
/** The modules posing them (now, or at a revision). */
export async function poseModules(rev = null) {
  const get = (p) => (rev ? oldModule(rev, p, { siblings: SIB.filter((q) => q !== p) }) : repo(p));
  return { animals: await get('src/render/animals.js'), dogs: await get('src/render/dogs.js') };
}
/** A tree's every node: place, turn (quaternion), scale, showing. */
const nodes = (root) => {
  const out = [];
  root.traverse((o) => out.push(o.visible ? 1 : 0, ...o.position.toArray(), ...o.quaternion.toArray(), ...o.scale.toArray()));
  return out;
};
// (the acts, each at a speed: standing, every gait, and the acts with poses of their own)
const ACTS = [['stand', 0], ['walk', 0.8], ['walk', 1.8], ['trot', 3], ['run', 6], ['run', 12], ['graze', 0], ['sit', 0], ['lie', 0], ['stalk', 0.6], ['flee', 9], ['takeoff', 2], ['flap', 6], ['land', 3], ['glide', 8]];
const ANIMALS = ['cat', 'tiger', 'lion', 'squirrel', 'rabbit', 'mouse', 'crow', 'eagle', 'swallow', 'chicken', 'deer', 'boar', 'fox', 'horse', 'cattle', 'sheep', 'elephant'];
const BREEDS = ['shepherd', 'labrador', 'husky'];

/** Every creature posed: { name → [frame → numbers] }. */
export function creaturePoses(M) {
  const out = {};
  for (const sp of ANIMALS) {
    const F = M.animals.buildAnimal(sp, undefined, 1, { seed: 0.3 });
    const fr = [];
    let t = 0;
    for (const [anim, speed] of ACTS)
      for (let k = 0; k < 4; k++) {
        t += 0.07;
        M.animals.poseAnimal(F, { species: sp, anim, speed, p: [0, 0, 0], yaw: 0, seed: 0.3, air: anim === 'takeoff' || anim === 'flap' || anim === 'land' || anim === 'glide' }, t, 0.07);
        fr.push(nodes(F.root));
      }
    out[sp] = fr;
  }
  for (const breed of BREEDS) {
    const F = M.dogs.buildDog(breed, 1);
    const fr = [];
    let t = 0;
    for (const [anim, speed] of [...ACTS, ['bark', 0], ['stand', 0.1]])
      for (let k = 0; k < 4; k++) {
        t += 0.07;
        const d = { anim, speed, p: [1, 0, 2], seed: 0.4, mood: { earYaw: 0.3, flat: 0.1, droop: 0, prick: 0.6, high: 0.2, wag: k / 3, tuck: 0, fear: 0, alert: 0.7, eyes: 0.2, hackles: 0, snarl: 0 } };
        M.dogs.poseDog(F, d, t, 0.07);
        M.dogs.poseDogMood(F, d, t, { mood: true, twitch: true, hackles: false, face: true });
        fr.push(nodes(F.root));
      }
    out[`dog:${breed}`] = fr;
  }
  return out;
}

/** The apes', monkeys' and phoenix's poses (their modules now, or at a revision): { name → [frame → numbers] }. */
export async function morePoses(rev = null) {
  const THREE = await import('three');
  const ape = rev ? await oldModule(rev, 'src/render/apePose.js') : await repo('src/render/apePose.js');
  const mon = rev ? await oldModule(rev, 'src/render/monkeyPose.js', { siblings: ['src/render/apePose.js'] }) : await repo('src/render/monkeyPose.js');
  const pho = rev ? await oldModule(rev, 'src/render/phoenix.js') : await repo('src/render/phoenix.js');
  const flat = (v) => (Array.isArray(v) ? v.flatMap(flat) : v && typeof v === 'object' ? Object.keys(v).sort().flatMap((k) => flat(v[k])) : typeof v === 'number' ? [v] : typeof v === 'boolean' ? [v ? 1 : 0] : []);
  const out = {};
  const looks = [null, [5, 0, 0.5], [-3, 1, -4], [0, 0, 5]];
  for (const [name, fn, anims] of [['ape', ape.poseOf, ['walk', 'carry', 'run', 'sit', 'eat', 'climb', 'beat', 'call', 'alert', 'dead']], ['monkey', mon.monkeyPoseOf, ['walk', 'run', 'climb', 'leap', 'hang', 'eat', 'groom', 'call', 'alert', 'dead']]]) {
    const fr = [];
    for (const anim of anims)
      for (let k = 0; k < 6; k++) {
        const m = { anim, phase: k / 6, p: [0, 0, 0], yaw: 0.3, pitch: (k - 3) * 0.4, speed: 1.2, look: looks[k % 4], dead: anim === 'dead' };
        fr.push(flat(fn(m, k * 0.37)));
        if (name === 'monkey') fr.push([mon.rootPitch(m), mon.rootPitch({ ...m, anim: 'hang' })]);
      }
    out[name] = fr;
  }
  const R = new pho.PhoenixRenderer(new THREE.Group());
  const f = { pos: [0, 2, 0], yaw: 0.2, pitch: 0, bank: 0, state: 'perched', t: 1, size: 1, span: 1, wing: 0, flap: 0, flapRate: 0, flare: 0, heat: 1, hurtFlash: 0, look: [4, 2.5, 0.3] };
  const world = { phoenixes: [f], size: [40, 40, 40] };
  const fr = [];
  for (let k = 0; k < 30; k++) {
    if (k === 10) f.look = [-6, 0, -1];
    if (k === 20) (f.state = 'flying'), (f.look = [0, 9, 3]);
    R.update(world, k * 0.05, 0.05, null);
    const b = R.birds[0];
    if (b) fr.push(nodes(b.g));
  }
  out.phoenix = fr;
  return out;
}

/**
 * The giant spider walked by its sim (the module on disk: compared with an old one by putting that file in its place,
 * --dump, and back): a stand of pines, the spider on the ground sent walking, creeping and running to a mark; its body
 * and every leg's joints each step.
 */
export async function spiderPoses() {
  const { createSimulation } = await repo('src/sim/createSimulation.js');
  const { seedSim, seedRandom } = await repo('src/sim/rng.js');
  seedSim(5);
  seedRandom(5);
  const sim = createSimulation({
    world: { size: [26, 12, 24], h: 0.25, ground: 'grass' },
    weather: { windSpeed: 0 },
    noFire: true,
    objects: [{ type: 'giantSpider', params: { cocoons: 0, lair: false, state: 'ground', seed: 3 }, x: 9.5, z: 10.2, y: 'auto' }],
  });
  const fr = [];
  for (let k = 0; k < 90; k++) {
    sim.step(sim.dt);
    const S = sim.world.giantSpiders?.[0];
    if (!S) continue;
    if (k === 2) (S.goal = [18, S.p[1], 18]), (S.state = 'hunt');
    fr.push([...S.p, ...S.f, ...S.u, ...S.legs.flatMap((L) => [...(L.hip ?? []), ...(L.knee ?? []), ...(L.ankle ?? []), ...(L.foot ?? []), L.lift ?? 0])]);
  }
  return { spider: fr };
}

const r12 = (v) => +v.toPrecision(12);
/** Poses summarized for the fixture: per creature and frame its length, sum, weighted sum and first 12 numbers. */
export const poseSummary = (P) => Object.fromEntries(Object.entries(P).map(([k, frs]) => [k, frs.map((a) => [a.length, a.reduce((s, v) => s + v, 0), a.reduce((s, v, i) => s + v * ((i % 97) + 1), 0), ...a.slice(0, 12)].map(r12))]));

if (process.argv[1]?.endsWith('poseGolden.mjs')) {
  const now = { ...creaturePoses(await poseModules()), ...(await morePoses()), ...(await spiderPoses()) };
  if (process.argv.includes('--dump')) {
    writeFileSync(process.argv[process.argv.indexOf('--dump') + 1], JSON.stringify(now.spider));
    process.exit(0);
  }
  if (process.argv.includes('--write')) {
    const f = join(ROOT, 'test/fixtures/poseGolden.json');
    writeFileSync(f, JSON.stringify({ note: 'creatures posed (scripts/creatureFigures/poseGolden.mjs)', poses: poseSummary(now) }) + '\n');
    console.log('wrote', f);
  } else {
    const rev = process.argv[2]?.startsWith('--') ? 'eb394ad9' : process.argv[2] ?? 'eb394ad9';
    const old = { ...creaturePoses(await poseModules(rev)), ...(await morePoses(rev)) };
    let worst = 0, n = 0;
    // (the spider: its sim's poses with the old sim/giantSpider.js put in its place, --dump; given as --spider <file>)
    if (process.argv.includes('--spider')) old.spider = JSON.parse((await import('node:fs')).readFileSync(process.argv[process.argv.indexOf('--spider') + 1], 'utf8'));
    else delete now.spider;
    for (const [k, frs] of Object.entries(old)) frs.forEach((a, i) => ((worst = Math.max(worst, compareDumps(a, now[k][i], `${k} frame ${i}`, 1e-9))), n++));
    console.log(`poses: ${Object.keys(old).length} creatures, ${n} frames compared with ${rev}, worst difference ${worst}`);
  }
}
