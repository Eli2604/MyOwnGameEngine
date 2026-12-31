// WP-PAGESCENES (FEAT-492; the showcase audit's C2): creatures.html's two stages and test/pages/clouds.html's sky are
// files (public/library/stages/*.stage.json, src/files/pageStages.js), human.html's stage defaults a rules file
// (src/files/rules/humanStage.json), the intro's and the office raid's beds and one-shots their films' data
// (scene.film.sound). Each the same as the code it replaced (the pages and audio/introSound.js at 2e9045b34, read from git).
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { PAGE_STAGES, HUMAN_STAGE, stageParams } from '../src/files/pageStages.js';
import { reefTerrain } from '../src/world/gen/terrain/reef.js';
import { FILM_KINDS, filmOf, filmSound } from '../src/cinema/films.js';
import { oldModule } from '../scripts/creatureFigures/lib.mjs';
import { sceneKeyOf } from '../src/files/filmScenes.js';
import { diskSceneFile } from '../src/files/sceneKeys.js';

const ROOT = new URL('../', import.meta.url);
const REV = '2e9045b34';
const old = (p) => execFileSync('git', ['show', `${REV}:${p}`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 }).replace(/\r\n/g, '\n');
const now = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');
const hex = (s) => `0x${s.slice(1)}`;
const has = (src, s, what) => assert.ok(src.includes(s), `${what}: the old code has ${s}`);
const q = (s) => new URLSearchParams(s);

test('the creature studio: the old page\'s background, fog, ground, lens, shadow and each show\'s row', () => {
  const O = old('creatures.html');
  const S = PAGE_STAGES.creatureStudio;
  assert.equal(S.format, 'fireSim.pageStage');
  has(O, `scene.background = new THREE.Color(${hex(S.background)});`, 'background');
  has(O, `scene.fog = new THREE.Fog(${hex(S.fog.color)}, ${S.fog.near}, ${S.fog.far});`, 'fog');
  const G = S.planes[0];
  has(O, `new THREE.Mesh(new THREE.PlaneGeometry(${G.size}, ${G.size}), new THREE.MeshStandardMaterial({ color: ${hex(G.color)}, roughness: ${G.roughness} }));`, 'ground');
  assert.equal(G.y, 0);
  assert.equal(G.receiveShadow, true);
  has(O, `shadow: { half: ${S.shadow.half}, near: ${S.shadow.near}, far: ${S.shadow.far}, at: [${S.shadow.at.join(', ')}], bias: ${S.shadow.bias} }`, 'shadow');
  has(O, `new THREE.PerspectiveCamera(num('fov', ${S.camera.fov}), innerWidth / innerHeight, ${S.camera.near}, ${S.camera.far})`, 'camera');
  has(O, `const t0 = num('t', ${S.settle});`, 'settle');
  const A = S.shows.ape, M = S.shows.monkey;
  // (the old code wrote 1.0)
  const v = (a) => `[${a.map((x) => (x === 1 ? '1.0' : x)).join(', ')}]`;
  has(O, `vec('cam', show === 'ape' ? ${v(A.cam)} : ${v(M.cam)})`, 'cam');
  has(O, `vec('look', show === 'ape' ? ${v(A.look)} : ${v(M.look)})`, 'look');
  has(O, `(i - (n - 1) / 2) * (show === 'ape' ? ${A.spacing} : ${M.spacing}), 0, -i * ${A.row}]`, 'spacing');
  assert.equal(M.row, A.row);
  has(O, `qs.get('anim') ?? (show === 'ape' ? '${A.anim}' : '${M.anim}')`, 'anim');
  has(O, `species: qs.get('species') ?? '${A.species}', role: qs.get('build') ?? '${A.build}'`, 'ape');
  has(O, `species: qs.get('species') ?? '${M.species}'`, 'monkey');
  assert.ok(!('build' in M), 'a monkey has no role');
  const L = S.life;
  has(O, `phase: ${L.phase} + i * ${L.phaseStep}, speed: 0, size: num('size', ${A.size}), seed: ${L.seed} + i * ${L.seedStep}`, 'life');
  has(O, `(m.anim === 'walk' ? ${L.rate.walk} : ${L.rate.other})`, 'rate');
  has(O, `num('n', ${A.count})`, 'count');
  has(O, `num('yaw', ${A.yaw})`, 'yaw');
  assert.equal(M.count, A.count);
  assert.equal(M.size, A.size);
});

test('the studio\'s URL numbers: each show that has the parameter, the file left as it is', () => {
  const S = stageParams(PAGE_STAGES.creatureStudio, q('n=3&cam=0,1.3,1.6&look=0,1.1,0&build=blackback&species=capuchin&anim=walk&size=1.2&yaw=30&t=3&fov=40'));
  assert.deepEqual(S.shows.ape.cam, [0, 1.3, 1.6]);
  assert.deepEqual(S.shows.monkey.look, [0, 1.1, 0]);
  assert.equal(S.shows.ape.build, 'blackback');
  assert.ok(!('build' in S.shows.monkey), 'build only where a show has it');
  assert.equal(S.shows.monkey.species, 'capuchin');
  assert.equal(S.shows.ape.count, 3);
  assert.equal(S.shows.monkey.size, 1.2);
  assert.equal(S.shows.ape.yaw, 30);
  assert.equal(S.settle, 3);
  assert.equal(S.camera.fov, 40);
  assert.deepEqual(PAGE_STAGES.creatureStudio.shows.ape.cam, [0, 1.25, 1.9], 'the file unchanged');
  assert.deepEqual(stageParams(PAGE_STAGES.creatureStudio, q('')), PAGE_STAGES.creatureStudio);
});

test('the fish reef: the old page\'s simulation (the reef\'s terrain, its sea life), sea, murk, sand and the hunt', () => {
  const O = old('creatures.html');
  const S = PAGE_STAGES.fishReef;
  const sea = S.sea.level;
  has(O, `const sea = ${sea};`, 'sea level');
  const [T, L] = S.sim.objects;
  assert.deepEqual(T.params, reefTerrain({ width: 60, depth: 50, seaLevel: sea, land: 6, shallows: 8, deep: 8, slope: 8 }), 'the terrain: reefTerrain\'s params');
  has(O, `reefTerrain({ width: 60, depth: 50, seaLevel: sea, land: 6, shallows: 8, deep: 8, slope: 8 }), x: ${T.x}, z: ${T.z} }`, 'terrain');
  const P = L.params;
  has(O, `{ type: 'seaLife', params: { width: ${P.width}, depth: ${P.depth}, kind: '${P.kind}', schools: ${P.schools}, fishPerSchool: num('n', ${P.fishPerSchool}), species: qs.get('species') ?? '${P.species}', sharks: hunt ? 1 : ${P.sharks}, octopi: ${P.octopi}, bigFish: ${P.bigFish}, jellies: ${P.jellies}, crabs: ${P.crabs}, rays: ${P.rays}, seed: num('seed', ${P.seed}) }, x: ${L.x}, z: ${L.z} }`, 'sea life');
  const W = S.sim.world;
  has(O, `world: { size: [${W.size.join(', ')}], h: ${W.h}, ground: '${W.ground}' }, weather: { windSpeed: ${S.sim.weather.windSpeed} }, noFire: ${S.sim.noFire},`, 'world');
  has(O, `stepSea(sim, ${S.step});`, 'first step');
  has(O, `setWaterSun(sunDir, new THREE.Color(${S.sea.sun.color.join(', ')}), ${S.sea.sun.intensity});`, 'sun on the water');
  has(O, `const col = new THREE.Color(${S.background.join(', ')});`, 'murk');
  assert.deepEqual(S.fog.color, S.background);
  has(O, `scene.fog = new THREE.FogExp2(col, num('fog', ${S.fog.density}));`, 'fog');
  const G = S.planes[0];
  has(O, `new THREE.Mesh(new THREE.PlaneGeometry(${G.size}, ${G.size}), new THREE.MeshStandardMaterial({ color: ${hex(G.color)}, roughness: ${G.roughness} }));`, 'sand');
  assert.equal(G.y, sea - 8);
  has(O, 'sand.position.y = sea - 8;', 'sand height');
  assert.ok(!G.receiveShadow);
  const H = S.hunt;
  has(O, `const a = world.time * ${H.speed};`, 'hunt speed');
  has(O, `Math.cos(a) * ${H.radius}, s.c[1], s.c[2] + Math.sin(a) * ${H.radius}]`, 'hunt radius');
  has(O, `M.sharks[0].mode = '${H.mode}';`, 'hunt mode');
  has(O, `vec('cam', hunt ? [${H.cam.join(', ')}] : [${S.view.cam.join(', ')}])`, 'hunt cam');
  assert.deepEqual(S.shadow, PAGE_STAGES.creatureStudio.shadow);
  assert.deepEqual(S.camera, PAGE_STAGES.creatureStudio.camera);
});

test('the reef\'s URL numbers: the school, the species, the seed, the hunt, the murk and the camera', () => {
  const S = stageParams(PAGE_STAGES.fishReef, q('n=60&species=anchovy&seed=7&hunt=1&fog=0.05&cam=0,1,5'));
  const P = S.sim.objects[1].params;
  assert.deepEqual([P.fishPerSchool, P.species, P.seed, P.sharks], [60, 'anchovy', 7, 1]);
  assert.equal(S.fog.density, 0.05);
  assert.deepEqual(S.view.cam, [0, 1, 5]);
  assert.deepEqual(S.hunt.cam, [0, 1, 5]);
  assert.equal(stageParams(PAGE_STAGES.fishReef, q('hunt=')).sim.objects[1].params.sharks, 0, 'hunt= off, as !!qs.get(\'hunt\')');
  assert.equal(stageParams(PAGE_STAGES.fishReef, q('')).sim.objects[1].params.sharks, 0);
});

test('the clouds page: the old page\'s weather, lens, eye, lights, ground and blocks', () => {
  const O = old('test/pages/clouds.html');
  const S = PAGE_STAGES.cloudsSky;
  const W = S.weather;
  has(O, `const W = { time: num('time', ${W.time}), season: '${W.season}', sunshine: ${W.sunshine}, clouds: num('clouds', ${W.clouds}), cloudKind: q.get('kind') ?? '${W.cloudKind}', rain: num('rain', ${W.rain}), fog: num('fog', ${W.fog}), lightning: num('lightning', ${W.lightning}), windSpeed: num('wind', ${W.windSpeed}), windDir: ${W.windDir} };`, 'weather');
  assert.deepEqual(Object.keys(W), ['time', 'season', 'sunshine', 'clouds', 'cloudKind', 'rain', 'fog', 'lightning', 'windSpeed', 'windDir']);
  has(O, "if (q.has('day')) W.day = num('day', 190);", 'day');
  assert.ok(!('day' in W));
  assert.equal(stageParams(S, q('day=200')).weather.day, 200);
  const C = S.camera;
  has(O, `new THREE.PerspectiveCamera(${C.fov}, innerWidth / innerHeight, ${C.near}, ${C.far});`, 'camera');
  has(O, `const yaw = (num('yaw', ${C.yaw}) * Math.PI) / 180, pitch = (num('pitch', ${C.pitch}) * Math.PI) / 180;`, 'view');
  has(O, `camera.position.set(0, num('y', ${C.y}), 0);`, 'eye');
  has(O, `Math.cos(pitch) * ${C.look}, camera.position.y + Math.sin(pitch) * ${C.look}, Math.cos(yaw) * Math.cos(pitch) * ${C.look});`, 'look');
  const { sun, hemi } = S.light;
  has(O, `new THREE.DirectionalLight(${hex(sun.color)}, ${sun.intensity});`, 'sun');
  has(O, `sun.intensity = ${sun.intensity} * light *`, 'sun at full');
  has(O, `new THREE.HemisphereLight(${hex(hemi.sky)}, ${hex(hemi.ground)}, ${hemi.intensity});`, 'hemisphere');
  const G = S.planes[0];
  has(O, `new THREE.PlaneGeometry(${G.size}, ${G.size}), shadowed(new THREE.MeshStandardMaterial({ color: ${hex(G.color)}, roughness: ${G.roughness} })));`, 'ground');
  assert.equal(G.cloudShadow, true);
  const B = S.blocks;
  has(O, `shadowed(new THREE.MeshStandardMaterial({ color: ${hex(B.color)}, roughness: ${B.roughness} }));`, 'blocks\' look');
  has(O, `for (let k = 0; k < ${B.count}; k++) {`, 'blocks');
  has(O, `const a = k * ${B.turn}, r = ${B.r0} + k * ${B.dr};`, 'spiral');
  has(O, `new THREE.BoxGeometry(${B.size}, ${B.height} + (k % ${B.heightCycle}) * ${B.heightStep}, ${B.size})`, 'box');
  has(O, `let t = num('t', ${S.start}), frames = 0;`, 'clock');
  has(O, `const flash = num('flash', ${S.flash});`, 'flash');
  const X = stageParams(S, q('time=18&clouds=0.45&kind=cumulus&rain=3&fog=0.2&lightning=1&wind=9&yaw=90&pitch=5&y=20&t=0&flash=1'));
  assert.deepEqual([X.weather.time, X.weather.clouds, X.weather.cloudKind, X.weather.rain, X.weather.fog, X.weather.lightning, X.weather.windSpeed], [18, 0.45, 'cumulus', 3, 0.2, 1, 9]);
  assert.deepEqual([X.camera.yaw, X.camera.pitch, X.camera.y, X.start, X.flash], [90, 5, 20, 0, 1]);
});

test('the pages read their stages: no stage numbers, planes or hand-made materials left in their inline JS', () => {
  const C = now('creatures.html');
  assert.match(C, /stageParams\(show === 'fish' \? PAGE_STAGES\.fishReef : PAGE_STAGES\.creatureStudio, qs\)/);
  assert.match(C, /stageBackdrop\(scene, S\)/);
  for (const re of [/MeshStandardMaterial/, /PlaneGeometry/, /new THREE\.Fog/, /reefTerrain/, /0x9fb8cf/, /num\(/]) assert.ok(!re.test(C), `creatures.html: ${re}`);
  const K = now('test/pages/clouds.html');
  assert.match(K, /stageParams\(PAGE_STAGES\.cloudsSky, q\)/);
  for (const re of [/MeshStandardMaterial/, /PlaneGeometry/, /BoxGeometry/, /num\(/, /new THREE\.DirectionalLight\(0x/]) assert.ok(!re.test(K), `clouds.html: ${re}`);
  const H = now('human.html');
  for (const re of [/0x24272b/, /half: 0\.8/, /num\('yaw', 12\)/, /const head = new THREE\.Vector3\(0, 1\.6, 0\)/]) assert.ok(!re.test(H), `human.html: ${re}`);
});

test('the human lab\'s stage defaults: the old page\'s background, lens, head, shadow and first view', () => {
  const O = old('human.html');
  const S = HUMAN_STAGE;
  has(O, `scene.background = new THREE.Color(${hex(S.background)});`, 'background');
  has(O, `new THREE.PerspectiveCamera(num('fov', ${S.camera.fov}), innerWidth / innerHeight, ${S.camera.near}, ${S.camera.far});`, 'camera');
  has(O, `const head = new THREE.Vector3(${S.head.join(', ')});`, 'head');
  has(O, `const smoothC = new THREE.Vector3(${S.head.join(', ')});`, 'the view\'s centre');
  has(O, `shadow: { half: ${S.shadow.half}, near: ${S.shadow.near}, far: ${S.shadow.far}, at: head, normalBias: ${S.shadow.normalBias} }`, 'shadow');
  const V = S.view;
  has(O, `const view0 = { yaw: num('yaw', ${V.yaw}), pitch: num('pitch', ${V.pitch}), dist: num('dist', n > 1 ? ${V.group[0]} + n * ${V.group[1]} : ${V.dist}) };`, 'view');
});

test('the films\' sounds are their films\' data: the intro\'s and the office raid\'s ambience as audio/introSound.js had them', async () => {
  const { INTRO_AMBIENCE, OFFICE_AMBIENCE } = await oldModule(REV, 'src/audio/introSound.js');
  // (the intro a world on the Fantasy world, FEAT-493: its film in its patch)
  assert.deepEqual(sceneKeyOf(FILM_KINDS.intro.file, 'film').sound.ambience, INTRO_AMBIENCE);
  assert.deepEqual(FILM_KINDS.office.file.scene.film.sound.ambience, OFFICE_AMBIENCE);
  // the player gets the same sound options as before: the intro's ambience, the office's ambience and its events
  const intro = diskSceneFile('intro').scene;
  const office = JSON.parse(JSON.stringify(FILM_KINDS.office.file.scene));
  assert.deepEqual(filmOf(intro).sound.ambience, INTRO_AMBIENCE);
  assert.deepEqual(filmOf(office).sound.ambience, OFFICE_AMBIENCE);
  // (its events' sounds its film's data too since WP-PAGESCENES2: test/pageScenes2.test.js)
  assert.equal(typeof filmOf(office).sound.events, 'object');
  // (a scene saved before its film carried its sound: its kind's file's)
  delete office.film.sound;
  assert.deepEqual(filmOf(office).sound.ambience, OFFICE_AMBIENCE);
  // the spell hall's none, the kraken's beats none of the intro's (no ambience before either)
  assert.deepEqual(filmSound(FILM_KINDS.spellHall, FILM_KINDS.spellHall.file.scene.film).ambience, {});
  const K = FILM_KINDS.kraken.file.scene.film;
  assert.ok(!filmSound(FILM_KINDS.kraken, K).ambience);
  for (const b of K.beats) assert.ok(!(b.id in INTRO_AMBIENCE), `kraken's ${b.id}: no ambience before either`);
  // no table in code
  const src = now('src/audio/introSound.js');
  assert.ok(!/INTRO_AMBIENCE|OFFICE_AMBIENCE/.test(src));
  assert.ok(!/OFFICE_AMBIENCE/.test(now('src/cinema/films.js')));
});
