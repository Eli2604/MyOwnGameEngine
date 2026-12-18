// FEAT-205 (PLAN3 HE (d)): a scene opened from its file against the same scene made by its place builder in code
// (src/scenarios.js SCENARIOS, the builders it calls), before the builder is deleted. For each key: the two scenes
// compared as data (every path where they differ), then the world each builds (sim/createSimulation.js, its start
// place, or each place named): the objects (children too), the voxels per material, the world's lists (vessels,
// doors, props, trees, vehicles, …), the agents (sim.ai's lists) and the film points. Exit 1 if any differ.
//   node scripts/scenesOut/cmpSceneFiles.mjs rescueTeam heliTreeFall [--places=all|a,b] [--no-build]
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const repo = (p) => import(pathToFileURL(join(ROOT, p)).href);
const args = process.argv.slice(2);
const keys = args.filter((a) => !a.startsWith('--'));
const placesArg = args.find((a) => a.startsWith('--places='))?.split('=')[1] ?? null;
const build = !args.includes('--no-build');

const { SCENARIOS, cloneScene, zoneScene } = await repo('src/scenarios.js');
const { readSceneFile } = await repo('src/editor/sceneFile.js');
const { createSimulation } = await repo('src/sim/createSimulation.js');
const { seedRandom } = await repo('src/sim/rng.js').catch(() => ({}));

/** Every path where two values differ (JSON data), at most `max`. */
function diffs(a, b, path = '', out = [], max = 20) {
  if (out.length >= max) return out;
  if (a === b) return out;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object' || Array.isArray(a) !== Array.isArray(b)) {
    if (!(typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 1e-9)) out.push(`${path || '.'}: ${JSON.stringify(a)?.slice(0, 80)} ≠ ${JSON.stringify(b)?.slice(0, 80)}`);
    return out;
  }
  const ks = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of ks) diffs(a[k], b[k], Array.isArray(a) ? `${path}[${k}]` : `${path}.${k}`, out, max);
  return out;
}

const countObjects = (objs = []) => objs.reduce((n, o) => n + 1 + countObjects(o?.children ?? []), 0);
const countPoints = (v) => (Array.isArray(v) ? v.reduce((n, x) => n + countPoints(x), 0) : v && typeof v === 'object' ? Object.entries(v).reduce((n, [k, x]) => n + (k === 'points' && x && typeof x === 'object' ? Object.keys(x).length : 0) + countPoints(x), 0) : 0);

/** What a scene's world holds: { objects, voxels: {mat: n}, lists: {name: n}, agents: {name: n}, points }. */
function worldOf(scene) {
  seedRandom?.(1);
  const sim = createSimulation(scene);
  const w = sim.world;
  const voxels = {};
  for (let i = 0; i < w.mat.length; i++) if (w.mat[i]) voxels[w.mat[i]] = (voxels[w.mat[i]] ?? 0) + 1;
  const lists = {};
  for (const [k, v] of Object.entries(w)) if (Array.isArray(v) && v.length) lists[k] = v.length;
  const agents = {};
  for (const [k, v] of Object.entries(sim.ai ?? {})) if (Array.isArray(v) && v.length) agents[k] = v.length;
  return { objects: countObjects(scene.objects), voxels, lists, agents, points: countPoints(scene), size: w.size };
}

const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
let bad = 0;
for (const key of keys) {
  const code = SCENARIOS[key];
  if (!code) {
    console.log(`${key}: no scene in src/scenarios.js`);
    bad++;
    continue;
  }
  const text = readFileSync(join(ROOT, 'public/examples/scenes', key, `${key}.scene.json`), 'utf8');
  const read = readSceneFile(text);
  if (read.base) {
    console.log(`${key}: a variant of ${read.base} (compare its base)`);
    continue;
  }
  const file = read.scene;
  // (a film's script is the file's own, never the code's: PLAN3 DO; compared without it)
  const a = JSON.parse(JSON.stringify(code));
  const b = JSON.parse(JSON.stringify(file));
  if (b.film && !a.film) delete b.film;
  const d = diffs(a, b);
  console.log(`${key}: data ${d.length ? `DIFFERS (${d.length}${d.length >= 20 ? '+' : ''})` : 'the same'}; ${countObjects(a.objects)} objects, ${a.zones ? Object.keys(a.zones).length : 0} places, ${countPoints(a)} points`);
  for (const l of d) console.log(`  ${l}`);
  if (d.length) bad++;
  if (!build) continue;
  const places = !a.zones ? [null] : placesArg === 'all' ? Object.keys(a.zones) : placesArg ? placesArg.split(',') : [a.startZone ?? Object.keys(a.zones)[0]];
  for (const p of places) {
    const sa = p ? zoneScene(cloneScene(a), p) : cloneScene(a);
    const sb = p ? zoneScene(cloneScene(b), p) : cloneScene(b);
    const t0 = performance.now();
    const wa = worldOf(sa);
    const t1 = performance.now();
    const wb = worldOf(sb);
    const t2 = performance.now();
    const wd = diffs(wa, wb);
    console.log(`  ${p ?? '(the scene)'}: world ${wd.length ? 'DIFFERS' : 'the same'}: ${wa.objects} objects, ${sum(wa.voxels)} voxels in ${Object.keys(wa.voxels).length} materials, lists ${JSON.stringify(wa.lists)}, agents ${JSON.stringify(wa.agents)}; built ${Math.round(t1 - t0)} / ${Math.round(t2 - t1)} ms`);
    for (const l of wd) console.log(`    ${l}`);
    if (wd.length) bad++;
  }
}
process.exitCode = bad ? 1 : 0;
