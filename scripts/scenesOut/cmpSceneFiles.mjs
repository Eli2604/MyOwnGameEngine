// FEAT-205 (PLAN3 HE (d)): a scene opened from its file against the same scene made by its place builder in code
// (src/scenarios.js SCENARIOS, the builders it calls), before the builder is deleted. For each key: the two scenes
// compared as data (every path where they differ), then the world each builds (sim/createSimulation.js, its start
// place, or each place named): the objects (children too), the voxels per material, the world's lists (vessels,
// doors, props, trees, vehicles, …), the agents (sim.ai's lists) and the film points. Exit 1 if any differ.
// With REV=<commit>: the code side is src/scenarios.js and the place builders as they were at that commit (once deleted),
// fetched from git into the system's temp folder, their other imports today's.
//   [REV=<commit>] node scripts/scenesOut/cmpSceneFiles.mjs rescueTeam heliTreeFall [--places=all|a,b] [--no-build]
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname, posix } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const repo = (p) => import(pathToFileURL(join(ROOT, p)).href);
const args = process.argv.slice(2);
const keys = args.filter((a) => !a.startsWith('--'));
const placesArg = args.find((a) => a.startsWith('--places='))?.split('=')[1] ?? null;
const build = !args.includes('--no-build');

/** The builders' files at REV (scenarios.js imports them), the rest of the repo as it is now. */
const BUILDERS = ['src/scenarios.js', 'src/campIsland.js', 'src/fantasyWorld.js', 'src/portCity.js', 'src/intro/introScene.js', 'src/office/officeScene.js', 'src/spellHall/spellHallScene.js', 'src/smithyPlace.js', 'src/surveilScene.js', 'src/heliBattle.js', 'src/scenes/rescueTeam.js', 'src/scenes/heliTreeFall.js'];
async function atRev(rev) {
  const base = join(tmpdir(), 'cmpSceneFiles', rev.replace(/[^\w.-]/g, '_'));
  const have = new Set(BUILDERS.filter((p) => { try { execFileSync('git', ['cat-file', '-e', `${rev}:${p}`], { cwd: ROOT, stdio: 'ignore' }); return true; } catch { return false; } }));
  for (const p of have) {
    const out = join(base, p);
    if (existsSync(out)) continue;
    const src = execFileSync('git', ['show', `${rev}:${p}`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 });
    const fixed = src.replace(/(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])(\.{1,2}\/[^'"]+)\2/g, (all, pre, q, spec) => {
      const target = posix.normalize(posix.join(posix.dirname(p), spec));
      return have.has(target) ? all : `${pre}${q}${pathToFileURL(join(ROOT, target)).href}${q}`;
    });
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, fixed);
  }
  return import(pathToFileURL(join(base, 'src/scenarios.js')).href);
}
const REV = process.env.REV ?? null;
// (no REV: the files against themselves, src/scenarios.js gone: FEAT-205 (e)(2))
const { SCENARIOS, cloneScene, zoneScene } = REV ? await atRev(REV) : await repo('src/editor/sceneKeys.js').then((K) => ({ ...K, SCENARIOS: K.diskSceneTable() }));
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
