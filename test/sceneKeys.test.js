/**
 * Scenes from their files (PLAN3 HE, FEAT-205): a key (?scenario=…, an old key that is a place of a
 * world) opens its scene file (src/editor/sceneKeys.js; in node scripts/sceneFiles.mjs) as the code's
 * table opened it; the files checked as files (scripts/scenes.mjs validateExamples), a wrong one said.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCENARIOS, openScenario, cloneScene } from './scenes.js';
import { sceneFiles, SCENARIO_ALIASES, WEATHERS, resolveKey, openKey } from '../src/editor/sceneKeys.js';
import { diskScenes, openScene, readSceneText, sceneOf } from '../scripts/sceneFiles.mjs';
import { validateExamples } from '../scripts/scenes.mjs';
import { defaultWeather } from '../src/sim/weather.js';

const strip = ({ film, ...rest }) => rest;

test('every key opens its file as the code opened it (a world, a place of one in its weather and from its camera)', async () => {
  for (const id of Object.keys(SCENARIOS)) {
    const o = await openScene(id);
    assert.ok(o, `${id}: a file`);
    assert.deepEqual(strip(o.scene), strip(cloneScene(SCENARIOS[id])), id);
    assert.equal(o.base, null);
  }
  for (const [id, a] of Object.entries(SCENARIO_ALIASES)) {
    const o = await openScene(id);
    assert.equal(o.base, a.scenario, `${id}: a variant of ${a.scenario}`);
    assert.equal(o.zone, a.zone);
    assert.equal(o.scene.startZone, a.zone);
    assert.deepEqual(strip(o.scene), strip(openScenario(id)), id);
  }
  assert.equal(await openScene('noSuchScene'), null);
  await assert.rejects(sceneOf('noSuchScene'), /no scene "noSuchScene"/);
});

test('a key over a table: resolveKey and openKey as scenarios.js had them', () => {
  assert.deepEqual(resolveKey('winterTea', SCENARIOS), { scenario: 'carrier', zone: 'lake', weather: 'LAKESIDE_WINTER' });
  assert.deepEqual(resolveKey('dunes', SCENARIOS), { scenario: 'dunes', zone: null });
  assert.equal(resolveKey('nope', SCENARIOS), null);
  const sc = openKey('winterTea', SCENARIOS);
  assert.equal(sc.startZone, 'lake');
  const zd = sc.zones.lake;
  assert.equal((sc.zones[zd.weatherOf] ?? zd).weather.ambient, WEATHERS.LAKESIDE_WINTER.ambient);
  assert.deepEqual(openKey('riverPatrol', SCENARIOS).zones.greatForest.walkStart, { p: [64, null, 33], yaw: -2.29 });
});

test('the named weathers are a data file (src/files/rules/weathers.json), as the code made them', () => {
  assert.deepEqual(Object.keys(WEATHERS), ['LAKESIDE_AUTUMN', 'LAKESIDE_WINTER', 'LAKESIDE_RAIN', 'CAMP_NIGHT', 'RIVER_DAWN', 'CITY_NIGHT']);
  // (the city at night: the clock alone, the city's own weather kept: the link ?scenario=city&time=23:00 as a variant, FEAT-9)
  assert.deepEqual(WEATHERS.CITY_NIGHT, { time: 23 });
  assert.deepEqual(WEATHERS.CAMP_NIGHT, { ...defaultWeather(), ambient: 12, humidity: 0.7, windSpeed: 4, windDir: 20, time: 23.5, clock: 'fixed', sunshine: 0.9, clouds: 0.15 });
});

test('the files are read once each; the index lists the scenes of their own and the variants', async () => {
  let reads = 0;
  const S = sceneFiles((p) => (reads++, readSceneText(p)));
  await S.open('teaGarden');
  const n = reads;
  assert.equal(n, 3, 'the index, the variant, its base');
  await S.open('carrier');
  await S.open('laundry');
  assert.equal(reads, n + 1, 'the carrier read once; the laundry variant its own file only');
  const own = await diskScenes().scenes();
  assert.ok(own.every((e) => !e.base));
  assert.equal(own.length, Object.keys(SCENARIOS).length);
  assert.ok(await diskScenes().has('metalBars'));
});

test('the example files check as files, and a wrong one is said', async () => {
  const { errors, n, items } = await validateExamples();
  assert.deepEqual(errors, []);
  // (the library examples: agents, groups, stories; the objects' are the 📦 library itself since PLAN3 HC)
  assert.ok(n >= 100 && items >= 40, `${n} scenes, ${items} library examples`);
});

test('what is wrong in an example tree is said (an unknown object, a variant of a place not there, a stray folder)', async () => {
  const { mkdtemp, mkdir, writeFile, rm } = await import('node:fs/promises');
  const { join } = await import('node:path');
  const { tmpdir } = await import('node:os');
  const root = await mkdtemp(join(tmpdir(), 'examples-'));
  try {
    const put = async (p, v) => {
      await mkdir(join(root, p, '..'), { recursive: true });
      await writeFile(join(root, p), typeof v === 'string' ? v : JSON.stringify(v));
    };
    const project = (id, scene) => ({ format: 'fireSim.project', version: 1, id, title: id, start: { scene, as: 'environment' }, scenes: [scene] });
    await put('scenes/index.json', { format: 'fireSim.examples', version: 1, categories: ['A'], projects: [
      { id: 'yard', title: 'Yard', category: 'A', scene: 'yard.scene.json', start: { as: 'environment' } },
      { id: 'nook', title: 'Nook', category: 'A', scene: 'nook.scene.json', start: { as: 'environment' }, base: 'yard', zone: 'nook' },
    ] });
    await put('scenes/yard/project.json', project('yard', 'yard.scene.json'));
    await put('scenes/yard/yard.scene.json', { format: 'fireSim.scene', version: 1, scene: { name: 'Yard', world: { size: [8, 4, 8], h: 0.25, ground: 'soil' }, objects: [{ type: 'tree', x: 1, z: 1 }, { type: 'unicorn', x: 2, z: 2 }] } });
    await put('scenes/nook/project.json', project('nook', 'nook.scene.json'));
    await put('scenes/nook/nook.scene.json', { format: 'fireSim.scene', version: 1, id: 'nook', base: 'yard', at: { zone: 'nook' } });
    await put('scenes/stray/x.txt', 'x');
    const { errors } = await validateExamples({ root });
    const has = (re) => assert.ok(errors.some((e) => re.test(e)), `said: ${re} (${errors.join(' | ')})`);
    has(/yard\.scene\.json: objects\[1\] of a type the engine does not know \("unicorn"\)/);
    has(/nook\.scene\.json: its place "nook" is not a place of yard/);
    has(/scenes\/stray\/: not in the index/);
    has(/agents\/index\.json/);
    assert.ok(!errors.some((e) => /objects\[0\]/.test(e)), 'a tree is known');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
