// The look bench (AAA roadmap A0; docs/engine/rendering/look-bench.md): the shot list's shape, every shot's scene or
// figure there, a link's parameters into the camera, the time and the tier, the shooting script's plan and its dry run
// (no browser: the lead shoots).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { BENCH, hoursOf, shotOf, shotTiers, pageParams, benchUrl, pageQuery, parseBench, compareRows, benchAgent } from '../src/render/lookBench.js';
import { parseArgs, planRun, indexWith, runDir } from '../scripts/lookBench.mjs';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');
const json = (p) => JSON.parse(read(p));
const vec3 = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);

test('the shot list: its tiers are the quality levels, its shots well formed', () => {
  const levels = JSON.parse(/export const QUALITY_LEVELS = (\[[^\]]*\])/.exec(read('src/render/quality.js'))[1].replace(/'/g, '"'));
  assert.deepEqual(BENCH.tiers, levels);
  assert.ok(Array.isArray(BENCH.size) && BENCH.size.length === 2 && BENCH.size.every((n) => Number.isInteger(n) && n > 0));
  for (const k of ['frames', 'ms', 'rigMs', 'timeoutSec']) assert.ok(Number.isFinite(BENCH.settle[k]) && BENCH.settle[k] >= 0, k);
  const ids = BENCH.shots.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length, 'ids unique');
  // (a scene file's whole weather: the keys a shot may set)
  const weatherKeys = new Set(Object.keys(json('public/examples/scenes/rescueTeam/rescueTeam.scene.json').scene.weather));
  for (const s of BENCH.shots) {
    assert.match(s.id, /^[a-z0-9-]+$/, s.id);
    assert.ok(['teaser', 'rig', 'outdoor', 'indoor'].includes(s.group), `${s.id}: group`);
    assert.ok(s.tiers === 'all' || (Array.isArray(s.tiers) && s.tiers.every((t) => BENCH.tiers.includes(t))), `${s.id}: tiers`);
    assert.ok(Number.isFinite(s.fov) && s.fov >= 10 && s.fov <= 120, `${s.id}: fov`);
    if (s.kind === 'scene') {
      assert.ok(!!s.project !== !!s.scenario, `${s.id}: a project or a scenario`);
      assert.ok(vec3(s.camera) && vec3(s.target), `${s.id}: camera and target`);
      assert.notEqual(hoursOf(s.time), null, `${s.id}: time`);
      for (const k of Object.keys(s.weather ?? {})) assert.ok(weatherKeys.has(k), `${s.id}: weather key ${k}`);
    } else {
      assert.equal(s.kind, 'rig', `${s.id}: kind`);
      assert.ok(['figure', 'clothes', 'skin'].includes(s.view), `${s.id}: view`);
      assert.ok(Number.isFinite(s.turn), `${s.id}: turn`);
    }
  }
  // what A0 asks for: the teaser's shots, the Rig's face, hands and a garment, three outdoor scenes
  assert.ok(BENCH.shots.filter((s) => s.group === 'teaser').length >= 3);
  const rigFramings = BENCH.shots.filter((s) => s.group === 'rig').map((s) => s.framing);
  for (const k of ['face', 'hands', 'upper']) assert.ok(rigFramings.includes(k), `a ${k} close-up`);
  // (and the roadmap's steps' own: A14's coats close up, FEAT-334)
  assert.ok(BENCH.shots.filter((s) => s.group === 'outdoor').length >= 3);
});

test('every shot\'s scene, project or figure exists; the Rig\'s framings are the Rig\'s', () => {
  const agents = json('public/examples/agents/index.json').items;
  const studio = read('src/editor/assistantStudio.js');
  const framings = /const S = \{([\s\S]*?)\}\[shot\]/.exec(studio)[1];
  for (const s of BENCH.shots) {
    if (s.project) assert.ok(existsSync(new URL(`public/examples/scenes/${s.project}/project.json`, ROOT)), `${s.id}: project ${s.project}`);
    if (s.scenario) assert.ok(existsSync(new URL(`public/examples/scenes/${s.scenario}/${s.scenario}.scene.json`, ROOT)), `${s.id}: scene ${s.scenario}`);
    if (s.kind === 'rig') {
      const A = agents.find((a) => a.id === s.figure);
      assert.ok(A, `${s.id}: agent ${s.figure}`);
      const file = json(`public/examples/${A.file}`);
      assert.ok(file.agents.some((a) => a.name === A.title && a.kind === 'human'), `${s.id}: ${A.title} a human in ${A.file}`);
      assert.match(framings, new RegExp(`\\b${s.framing}:`), `${s.id}: framing ${s.framing}`);
    }
  }
});

test('the HDRI studio: a Poly Haven HDRI in assets/hdri/ with its licence and manifest', () => {
  const p = BENCH.studio.hdri;
  assert.match(p, /^assets\/hdri\/[\w.-]+\.hdr$/);
  const head = readFileSync(new URL(p, ROOT)).subarray(0, 10).toString('latin1');
  assert.match(head, /^#\?(RADIANCE|RGBE)/);
  const M = json('assets/hdri/manifest.json');
  const e = Object.values(M).find((x) => `assets/hdri/${x.file}` === p);
  assert.ok(e, 'in the manifest');
  assert.equal(e.license, 'CC0 1.0');
  assert.match(e.url, /^https:\/\/polyhaven\.com\/a\//);
  assert.match(read('assets/hdri/LICENSE'), /CC0 1\.0/);
});

test('hoursOf: h:mm into hours, else null', () => {
  assert.equal(hoursOf('17:12'), 17.2);
  assert.equal(hoursOf('9:30'), 9.5);
  assert.equal(hoursOf('06'), 6);
  for (const bad of [null, '', '25:00', '9:75', 'abc', '1730', '12:3']) assert.equal(hoursOf(bad), null, String(bad));
});

test('a link\'s ?bench=&tier= into the camera, the time, the weather and the tier', () => {
  const B = parseBench('?bench=teaser-team&tier=low');
  assert.equal(B.id, 'teaser-team');
  assert.equal(B.kind, 'scene');
  assert.equal(B.tier, 'low');
  assert.deepEqual(B.camera, [31, 3.2, 52]);
  assert.deepEqual(B.target, [26, 1.9, 44]);
  assert.equal(B.fov, 40);
  assert.ok(Math.abs(B.time - 17.2) < 1e-9);
  assert.equal(B.weather.rain, 0);
  // (the tier: ?tier=, else ?quality=, else the first)
  assert.equal(parseBench('?bench=pasture&quality=medium').tier, 'medium');
  assert.equal(parseBench('?bench=pasture').tier, BENCH.tiers[0]);
  // (none, an unknown shot or tier)
  assert.equal(parseBench('?scenario=pasture'), null);
  assert.match(parseBench('?bench=nope&tier=high').error, /no bench shot/);
  assert.match(parseBench('?bench=pasture&tier=epic').error, /no tier/);
  // (a Rig close-up: the figure, its framing, the studio)
  const R = parseBench('?bench=rig-face&tier=high');
  assert.equal(R.kind, 'rig');
  assert.equal(R.figure, 'ines');
  assert.equal(R.kit.helmet, false);
  assert.equal(R.kit.gear.face, 'none');
  assert.equal(parseBench('?bench=rig-kit&tier=high').kit, null);
  assert.equal(R.framing, 'face');
  assert.equal(R.studio.hdri, BENCH.studio.hdri);
  assert.equal(R.camera, undefined);
});

test('the page\'s parameters: the shot\'s filled in where the link leaves them out', () => {
  const q = pageQuery('?bench=pasture&tier=low');
  assert.equal(q.get('scenario'), 'pasture');
  assert.equal(q.get('quality'), 'low');
  assert.equal(q.get('time'), '09:30');
  assert.equal(q.get('clock'), 'fixed');
  assert.equal(q.get('shot'), '1');
  // (the link's own win; no second scene key)
  const q2 = pageQuery('?bench=pasture&tier=low&quality=high&project=rescueTeam');
  assert.equal(q2.get('quality'), 'high');
  assert.equal(q2.get('scenario'), null);
  // (no tier asked: no quality held)
  assert.equal(pageQuery('?bench=pasture').get('quality'), null);
  // (no bench: as it was)
  assert.equal(pageQuery('?scenario=city&quality=low').toString(), 'scenario=city&quality=low');
  const P = pageParams(shotOf('teaser-land'), 'ultra');
  assert.equal(P.project, 'rescueTeam');
  assert.equal(P.scenario, undefined);
  const R = pageParams(shotOf('rig-hands'), 'medium');
  assert.deepEqual(R, { mode: 'rig', nopanel: '1', t: '0', quality: 'medium' });
});

test('benchUrl: the full link, read back as the same shot and tier', () => {
  for (const s of BENCH.shots) {
    for (const t of shotTiers(s)) {
      const u = new URL(benchUrl('http://localhost:5173/', s, t));
      assert.equal(u.pathname, '/index.html');
      const B = parseBench(u.search);
      assert.equal(B.id, s.id);
      assert.equal(B.tier, t);
      assert.equal(pageQuery(u.search).get('quality'), t);
    }
  }
});

test('the script: its arguments, its plan, the runs\' index', () => {
  assert.throws(() => parseArgs([]), /--label/);
  assert.throws(() => parseArgs(['--label', 'a b']), /--label/);
  assert.throws(() => parseArgs(['--label', 'x', '--bogus']), /Unknown/);
  const O = parseArgs(['--label', 'before-A3', '--only', 'pasture,rig-face', '--tiers', 'high,low', '--url', 'http://127.0.0.1:5200/']);
  assert.deepEqual(O.only, ['pasture', 'rig-face']);
  assert.equal(O.url, 'http://127.0.0.1:5200');
  const plan = planRun(O);
  assert.deepEqual(plan.map((p) => p.file), ['rig-face-high.png', 'rig-face-low.png', 'pasture-high.png', 'pasture-low.png']);
  assert.ok(plan.every((p) => p.url.startsWith('http://127.0.0.1:5200/index.html?')));
  const all = planRun(parseArgs(['--dry']));
  assert.equal(all.length, BENCH.shots.reduce((n, s) => n + shotTiers(s).length, 0));
  assert.equal(planRun(parseArgs(['--dry', '--group', 'outdoor'])).length, OUTDOOR * BENCH.tiers.length);
  assert.throws(() => planRun(parseArgs(['--dry', '--only', 'nope'])), /no shot/);
  assert.throws(() => planRun(parseArgs(['--dry', '--tiers', 'epic'])), /no tier/);
  assert.equal(runDir('2026-12-24', 'before-A3'), '2026-12-24-before-A3');
  let I = indexWith(null, { dir: '2026-12-24-b', shots: 1 });
  I = indexWith(I, { dir: '2026-12-20-a', shots: 2 });
  I = indexWith(I, { dir: '2026-12-24-b', shots: 3 });
  assert.deepEqual(I.runs.map((r) => [r.dir, r.shots]), [['2026-12-20-a', 2], ['2026-12-24-b', 3]]);
  // (the runs' index kept in git, the pictures not)
  assert.match(read('.gitignore'), /^bench\/\*\r?$/m);
  assert.match(read('.gitignore'), /^!bench\/index\.json\r?$/m);
  assert.equal(json('bench/index.json').format, 'fireSim.lookBench');
});

test('the script\'s dry run: the links it would open, no browser', () => {
  const out = execFileSync(process.execPath, [fileURLToPath(new URL('scripts/lookBench.mjs', ROOT)), '--dry', '--label', 'x', '--date', '2026-01-02', '--group', 'rig'], { encoding: 'utf8' });
  const lines = out.trim().split(/\r?\n/);
  const RIG = BENCH.shots.filter((s) => s.group === 'rig').reduce((n, s) => n + shotTiers(s).length, 0);
  assert.match(lines[0], new RegExp(`look bench: ${RIG} pictures`));
  assert.match(lines[0], /2026-01-02-x/);
  assert.equal(lines.length, 1 + RIG);
  for (const l of lines.slice(1)) assert.match(l, /rig-\w+-\w+\.png\s+http:\/\/localhost:5173\/index\.html\?mode=rig&.*bench=rig-\w+&tier=\w+$/);
  const help = execFileSync(process.execPath, [fileURLToPath(new URL('scripts/lookBench.mjs', ROOT)), '--help'], { encoding: 'utf8' });
  assert.match(help, /--dry/);
});

const OUTDOOR = BENCH.shots.filter((s) => s.group === 'outdoor').length;

test('compareRows: two runs side by side', () => {
  const a = { dir: 'A', pictures: [{ shot: 'pasture', tier: 'high', file: 'pasture-high.png' }] };
  const b = { dir: 'B', pictures: [{ shot: 'pasture', tier: 'high', file: 'pasture-high.png' }, { shot: 'pasture', tier: 'low', file: 'pasture-low.png' }] };
  const rows = compareRows(a, b, { group: 'outdoor' });
  assert.equal(rows.length, OUTDOOR * BENCH.tiers.length);
  const hi = rows.find((r) => r.shot === 'pasture' && r.tier === 'high');
  assert.deepEqual([hi.a, hi.b], ['A/pasture-high.png', 'B/pasture-high.png']);
  const lo = rows.find((r) => r.shot === 'pasture' && r.tier === 'low');
  assert.deepEqual([lo.a, lo.b], [null, 'B/pasture-low.png']);
  assert.equal(compareRows(a, b, { tier: 'high' }).length, BENCH.shots.filter((s) => shotTiers(s).includes('high')).length); // (the Rig's WP-REBASE shots: ultra, medium, lowest)
});

/* ---------- WP-BENCHFIX (FEAT-329): the agent shown, its framing, the coats' and the shore's cameras ---------- */

const exampleAgent = (id) => {
  const E = json('public/examples/agents/index.json').items.find((a) => a.id === id);
  return json(`public/examples/${E.file}`).agents.find((a) => a.name === E.title);
};

test('benchAgent: the shot\'s kit (its gear merged) and looks over a copy of the agent, renamed', () => {
  const A = { name: 'Ines', kit: { helmet: true, pack: 'assault', gear: { face: 'sunglasses', acc: ['belt'] } }, looks: { hair: 'long', beard: 'clean' } };
  const was = JSON.stringify(A);
  const B = benchAgent(A, { kit: { helmet: false, gear: { face: 'none', headset: false } }, looks: { hair: 'bun' }, name: 'Ines (look bench)' });
  assert.equal(JSON.stringify(A), was, 'the agent passed untouched');
  assert.equal(B.name, 'Ines (look bench)');
  assert.deepEqual(B.kit, { helmet: false, pack: 'assault', gear: { face: 'none', acc: ['belt'], headset: false } });
  assert.deepEqual(B.looks, { hair: 'bun', beard: 'clean' });
  assert.deepEqual(benchAgent(A), JSON.parse(was), 'no overrides: a copy as it was');
});

test('the Rig close-ups: the face, hands and garment on bare figures (no helmet, glasses or headset), a kitted one too', async () => {
  const { normalizeAgent } = await import('../src/ai/agents.js');
  const { KIT_ITEMS } = await import('../src/ai/agentKit.js');
  const shown = (id) => {
    const R = parseBench(`?bench=${id}&tier=high`);
    return { R, A: normalizeAgent(benchAgent(exampleAgent(R.figure), { kit: R.kit, looks: R.looks, name: 'x (look bench)' })) };
  };
  for (const id of ['rig-face', 'rig-hands', 'rig-garment']) {
    const { A } = shown(id);
    assert.equal(A.kind, 'human', id);
    assert.equal(A.kit.helmet, false, `${id}: no helmet`);
    assert.ok(!KIT_ITEMS.glasses.on(A.kit), `${id}: no glasses (the soldier's default sunglasses off)`);
    assert.ok(!KIT_ITEMS.headset.on(A.kit), `${id}: no headset`);
    assert.ok([undefined, 'none'].includes(A.kit.gear?.head), `${id}: nothing on the head`);
    assert.notEqual(A.kit.mask, true, `${id}: no mask`);
  }
  // (the face's: her own looks, not another's: Ines's long dark hair, clean-shaven)
  const F = shown('rig-face');
  assert.equal(F.R.figure, 'ines');
  assert.deepEqual([F.A.looks.hair, F.A.looks.beard, F.A.looks.skin], ['long', 'clean', 'tan']);
  // (the hands': no gloves among his clothes)
  const H = shown('rig-hands');
  assert.ok(!(H.A.looks.cloth?.g ?? []).some((g) => g.t === 'gloves'), 'bare hands');
  // (and one kitted as the agent's file says: Lena in her helmet with her pack and radio)
  const K = shown('rig-kit');
  assert.equal(K.R.kit, null);
  assert.equal(K.A.kit.helmet, true);
  assert.equal(K.A.kit.pack, 'assault');
  assert.equal(K.A.kit.radio, 'handheld');
});

test('the shot\'s kit and looks reach the Rig\'s figure: the page passes them, benchFigure puts them on the agent it picks', () => {
  const ui = read('src/ui/lookBench.js');
  assert.match(ui, /benchFigure\(\{[^}]*kit: B\.kit, looks: B\.looks/);
  const ed = read('src/editor/editor.js');
  const bf = /async benchFigure\(a\) \{([\s\S]*?)\n  \}\r?\n/.exec(ed)[1];
  assert.match(bf, /benchAgent\(A0, \{ kit: a\.kit, looks: a\.looks/);
  // (the Rig's agent panel reads the library again before the agent is picked: its own copy, read when it was
  // mounted, had no such agent, and its select left the figure as it was)
  const reload = bf.indexOf('agents?.reload'), pick = bf.indexOf('this.selectAgent(A.name)'), show = bf.indexOf('showAgent(');
  assert.ok(reload > 0 && pick > reload && show > pick, 'reload, then pick, then show');
  assert.match(bf, /selected\?\.name/, 'the figure shown checked');
});

test('the close framings: the face and a hand two thirds of the picture, not held off by the orbit\'s least distance', async () => {
  const THREE = await import('three');
  const { studioMethods } = await import('../src/editor/assistantStudio.js');
  const bone = (y) => Object.assign(new THREE.Object3D(), {}).translateY(y);
  const group = new THREE.Group();
  const bones = { head: bone(1.62), handR: bone(0.85), hips: bone(1), chest: bone(1.3) };
  for (const b of Object.values(bones)) group.add(b);
  const fig = { group, bones };
  for (const [shot, span] of [['face', 0.21], ['hands', 0.19]]) {
    const camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.05, 250);
    const controls = { minDistance: 1, target: new THREE.Vector3(), update() {} };
    studioMethods.frameShot({ camera, controls }, fig, { shot, turn: 25 });
    const d = camera.position.distanceTo(controls.target);
    const H = 2 * d * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const fill = span / H;
    assert.ok(fill > 0.6 && fill < 0.7, `${shot}: ${(fill * 100).toFixed(0)}% of the height`);
    assert.ok(controls.minDistance < d, `${shot}: the orbit's least distance under the shot's (${controls.minDistance.toFixed(2)} m)`);
  }
});

test('the coats\' camera: 4–6 m from a wolf of wolfValley, the owl about, the wolves in sight through the wood', async () => {
  const { expandVegetation } = await import('../src/models/voxelizer.js');
  const S = json('public/examples/scenes/wolfValley/wolfValley.scene.json').scene;
  const B = shotOf('coats');
  assert.equal(B.scenario, 'wolfValley');
  const wolves = S.objects.filter((o) => o.type === 'dog' && o.params.breed === 'wolf');
  const owl = S.objects.find((o) => o.type === 'animal' && o.params.species === 'owl');
  const [cx, cy, cz] = B.camera;
  const near = Math.min(...wolves.map((w) => Math.hypot(w.x - cx, w.z - cz)));
  assert.ok(near >= 3.5 && near <= 6.5, `the nearest wolf ${near.toFixed(1)} m off`);
  assert.ok(Math.hypot(owl.x - cx, owl.z - cz) <= owl.params.range, 'the owl within its range of the camera');
  assert.ok(Math.hypot(owl.x - B.target[0], owl.z - B.target[2]) < 6, 'the owl\'s place behind the target');
  // (the wood's trunks and shrubs as the voxelizer scatters them: none on the camera, none across its line to two wolves)
  const veg = expandVegetation(S.objects, S.world.h).filter((o) => o.type === 'tree');
  // (a tree's trunk, a shrub's crown (5 m tall or less) under the line of sight; a wolf among a shrub's stems is seen)
  const r = (t) => (t.params.height <= 5 ? t.params.crownRadius * 0.9 : t.params.trunkRadius + 0.15);
  const ground = 1, body = 0.5;
  const blocks = (t, w) => {
    if (Math.hypot(t.x - w.x, t.z - w.z) < r(t)) return false;
    const dx = w.x - cx, dz = w.z - cz, L = dx * dx + dz * dz;
    const u = Math.max(0, Math.min(1, ((t.x - cx) * dx + (t.z - cz) * dz) / L));
    const y = cy + (ground + body - cy) * u - ground;
    return Math.hypot(cx + u * dx - t.x, cz + u * dz - t.z) < r(t) && (t.params.height > 5 || y < t.params.height);
  };
  assert.ok(!veg.some((t) => Math.hypot(t.x - cx, t.z - cz) < r(t) + 0.3), 'the camera in the open between them');
  const seen = wolves.filter((w) => !veg.some((t) => blocks(t, w)));
  assert.ok(seen.length >= 3, `wolves in sight: ${seen.map((w) => w.params.name).join(', ')}`);
  // (the camera over the ground, at a wolf's eye or a little above: the place's base is at 1 m)
  assert.ok(cy > 1.6 && cy < 3, 'the camera low');
});

test('the shore: the beach of seaSpray where its sand meets the causeway\'s rubble, the camera over the sea', async () => {
  const { seaRocksAt } = await import('../tools/authoring/lands/seaRocks.js');
  const S = json('public/examples/scenes/seaSpray/seaSpray.scene.json').scene;
  const R = S.objects.find((o) => o.type === 'seaRocks');
  const at = (x, z) => seaRocksAt(R.params, x - R.x, z - R.z);
  const B = shotOf('shore');
  assert.equal(B.scenario, 'seaSpray');
  assert.ok(shotOf('coast'), 'the old coast shot kept (the baseline compares against it)');
  const [tx, ty, tz] = B.target, [cx, cy, cz] = B.camera;
  // (sand above the sea and the causeway's rubble both within 2.5 m of the target)
  let sand = false, rubble = false;
  for (let dx = -2.5; dx <= 2.5; dx += 0.5)
    for (let dz = -2.5; dz <= 2.5; dz += 0.5) {
      const g = at(tx + dx, tz + dz);
      if (g.kind === 'sand' && g.top > R.params.seaLevel) sand = true;
      if (g.kind === 'causeway' || g.kind === 'rock') rubble = true;
    }
  assert.ok(sand && rubble, 'sand meets rubble at the target');
  assert.ok(Math.abs(ty - at(tx, tz).top) < 0.6, 'the target on the ground');
  const d = Math.hypot(cx - tx, cy - ty, cz - tz);
  assert.ok(d > 6 && d < 15, `${d.toFixed(1)} m off`);
  assert.ok(cy > R.params.seaLevel + 2 && cy > at(cx, cz).top + 2, 'the camera over the water');
  // (looking down at the beach a little: the land's top and the far land over it in the picture's upper half)
  const pitch = Math.atan2(ty - cy, Math.hypot(tx - cx, tz - cz)) * (180 / Math.PI);
  assert.ok(pitch < 0 && pitch > -B.fov / 2 + 2, `pitch ${pitch.toFixed(1)}°: the horizon in the picture`);
});

test('teaser-feet: aimed along the team\'s line where the scene\'s group stands (no movie on a bench page), every member in the frame', async () => {
  const { formationSlots } = await import('../src/ai/groups.js');
  const { terrainField, terrainAt } = await import('../src/world/gen/terrain/terrain.js');
  const S = json('public/examples/scenes/rescueTeam/rescueTeam.scene.json').scene;
  const G = S.objects.find((o) => o.type === 'agentGroup' && o.params.name === 'Rescue team');
  const T = S.objects.find((o) => o.type === 'terrain');
  const F = terrainField(T.params, S.world.h);
  const ground = (x, z) => terrainAt(T.params, S.world.h, x - T.x, z - T.z, F).y + S.world.h;
  const f = G.params.def.formation;
  const a = (G.rotation * Math.PI) / 180;
  const feet = formationSlots(f.shape, G.params.def.members.length, f.spacing, { facing: f.facing })
    .map(([x, , z]) => [G.x + x * Math.cos(a) + z * Math.sin(a), G.z - x * Math.sin(a) + z * Math.cos(a)])
    .map(([x, z]) => [x, ground(x, z), z]);
  const B = shotOf('teaser-feet');
  const [cx, cy, cz] = B.camera, [tx, ty, tz] = B.target;
  assert.ok(Math.min(...feet.map((p) => Math.hypot(p[0] - tx, p[2] - tz))) < 1, 'the target at a member\'s feet');
  assert.ok(ty - ground(tx, tz) > 0 && ty - ground(tx, tz) < 0.4, 'the target just over the ground');
  assert.ok(cy - ground(cx, cz) > 0.3 && cy - ground(cx, cz) < 1, 'the camera low over the ground');
  // (every member's feet inside the picture: the horizontal angle off the view within the 16:9 frame's half width)
  const half = Math.atan(Math.tan((B.fov * Math.PI) / 360) * (16 / 9));
  const yaw = Math.atan2(tx - cx, tz - cz);
  for (const p of feet) {
    let d = Math.atan2(p[0] - cx, p[2] - cz) - yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    assert.ok(Math.abs(d) < half, `a member at ${p[0].toFixed(1)}, ${p[2].toFixed(1)} in the frame (${((d * 180) / Math.PI).toFixed(0)}°)`);
    const r = Math.hypot(p[0] - cx, p[2] - cz);
    assert.ok(r > 1.5 && r < 10, `a member ${r.toFixed(1)} m off`);
  }
});

test('teaser-pond: the camera on the pond\'s bank out of the trees, the water under the target, looking into the low sun', async () => {
  const { terrainField, terrainAt } = await import('../src/world/gen/terrain/terrain.js');
  const { expandVegetation } = await import('../src/models/voxelizer.js');
  const { sunPosition } = await import('../src/sim/sky.js');
  const S = json('public/examples/scenes/rescueTeam/rescueTeam.scene.json').scene;
  const T = S.objects.find((o) => o.type === 'terrain');
  const F = terrainField(T.params, S.world.h);
  const at = (x, z) => terrainAt(T.params, S.world.h, x - T.x, z - T.z, F);
  const B = shotOf('teaser-pond');
  const [cx, cy, cz] = B.camera, [tx, ty, tz] = B.target;
  const pond = T.params.areas.find((a) => a.surface === 'water');
  assert.ok(Math.hypot(tx - (T.x + pond.x), tz - (T.z + pond.z)) < Math.min(pond.width, pond.depth) / 2, 'the target in the pond');
  assert.ok(at(tx, tz).fluid > 0, 'water under the target');
  const bank = at(cx, cz).y + S.world.h;
  assert.ok(!(at(cx, cz).fluid > 0) && cy - bank > 0.5 && cy - bank < 2, 'the camera on the bank, a person\'s eye over it');
  const trees = expandVegetation(S.objects, S.world.h).filter((o) => o.type === 'tree');
  assert.ok(!trees.some((t) => Math.hypot(t.x - cx, t.z - cz) < (t.params.crownRadius ?? 1) + 0.3), 'the camera out of the crowns');
  // (into the sun: its azimuth within the picture's half width of the look's)
  const sun = sunPosition(S.weather, hoursOf(B.time)).dir;
  const look = Math.atan2(tx - cx, tz - cz), toSun = Math.atan2(sun[0], sun[2]);
  const d = Math.abs(Math.atan2(Math.sin(look - toSun), Math.cos(look - toSun)));
  assert.ok(d < Math.atan(Math.tan((B.fov * Math.PI) / 360) * (16 / 9)), `the low sun ahead (${((d * 180) / Math.PI).toFixed(0)}° off the look)`);
});

test('every Rig shot’s agent as benchFigure puts it in: kept in the library over the agent panel’s autosave, picked, shown (rig-hands’ “No agent”)', async () => {
  const { installFakeDom } = await import('./fakeDom.js');
  const doc = installFakeDom();
  const { AGENT_EXAMPLE_FILES, normalizeAgent, putAgent, ensureLibrary, saveLibrary } = await import('../src/ai/agents.js');
  const { mountAgentPanel } = await import('../src/rig/agentPanel.js');
  const m = new Map();
  const S = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
  const e = { name: 'Soldier 1', archetype: 'soldier', skills: null, kit: {}, play() {}, fig: { allows: () => true }, d: {} };
  const applyAgent = (x, A) => Object.assign(x, { name: A.name, archetype: A.archetype, skill: A.skill, skills: A.skills ? A.skills.slice() : null, kit: { ...(A.kit ?? {}) }, looks: { ...A.looks }, body: A.body ? { ...A.body } : null, anim: A.anim, ownNodeClips: A.nodeClips ?? null });
  for (const B of BENCH.shots.filter((s) => s.kind === 'rig')) {
    // (the page opens on the agent picked last, changed on his figure: its autosave pending a moment)
    const ui = mountAgentPanel(doc.createElement('div'), { storage: S, delay: 20, selected: () => e, applyAgent });
    ui.select('Foot soldier');
    e.skills = [...(e.skills ?? []), 'rope'];
    ui.touch();
    assert.equal(ui.status(), 'saving');
    // editor.js benchFigure: the example's agent with the shot's kit and looks, put in, the panel read again, picked
    const E = AGENT_EXAMPLE_FILES.find((x) => x.id === B.figure || x.title === B.figure);
    const A0 = E.file.agents.find((q) => q?.name === E.title);
    assert.ok(A0, `${B.id}: ${E.title} in his file`);
    const A = normalizeAgent(benchAgent(A0, { kit: B.kit, looks: B.looks, name: `${E.title} (look bench)` }));
    const lib = ensureLibrary(S);
    putAgent(lib, A);
    assert.ok(saveLibrary(lib, S), `${B.id}: saved`);
    // (the autosave lands between the save and the pick: it keeps what was put in the library meanwhile)
    await new Promise((r) => setTimeout(r, 40));
    assert.ok(ensureLibrary(S).some((q) => q.name === A.name), `${B.id}: ${A.name} still in the library after the autosave`);
    assert.ok(ensureLibrary(S).find((q) => q.name === 'Foot soldier').skills.includes('rope'), 'the autosave itself kept');
    ui.reload();
    assert.equal(ui.select(A.name)?.name, A.name, `${B.id}: picked`);
    assert.equal(e.name, A.name, `${B.id}: on the figure`);
    // (the assistant's showAgent finds him by name: listAgents' library)
    assert.ok(ensureLibrary(S).some((q) => q.name === A.name && q.kind === 'human'), `${B.id}: listAgents has him`);
  }
  // benchFigure puts him in once the Rig is up, reads the panel again at once, and puts him again if he is gone
  const bf = /async benchFigure\(a\) \{([\s\S]*?)\n  \}\r?\n/.exec(read('src/editor/editor.js'))[1];
  assert.ok(bf.indexOf('await st.ready') < bf.indexOf('putAgent(lib, A)'), 'put in after the Rig is up');
  assert.match(bf, /if \(!saveLibrary\(lib\)\) throw/);
  assert.match(bf, /if \(!ensureLibrary\(\)\.some\(\(q\) => q\.name === A\.name\)\)/);
});

test('the Rig shot alone: the stage’s bench shot hides the selection ring, the IK balls, the paths and the bench’s objects; the user’s Rig keeps them', () => {
  const ui = read('src/ui/lookBench.js');
  assert.match(ui, /cleanRigShot\(canvas, st\)/);
  assert.match(ui, /stage\?\.setBenchShot\?\.\(true\)/);
  assert.match(ui, /dressedNow\(fig\(\)\)/, 'the shot waits until he is dressed');
  const st = read('src/rig/stage.js');
  for (const re of [/ring\.visible = !selected\.d\.dead && people\(\) && !benchShot/, /TR\.gizmos\.visible = TR\.gizmosOn && rigOverlays\.ik && !benchShot/, /A\.gizmos\.visible = A\.gizmosOn && rigOverlays\.ik && !benchShot/, /TR\.lines\.visible = [^;]*&& !benchShot/, /if \(benchShot\) for \(const h of propsStage\.holders\.values\(\)\) h\.group\.visible = false/])
    assert.match(st, re);
  const set = /setBenchShot\(on = true\) \{([\s\S]*?)\n    \},/.exec(st)[1];
  assert.ok(!/saveOverlays|setOverlay|toggleView/.test(set), 'the user’s overlays and views not changed');
  assert.match(set, /ring\.visible = false/);
});
