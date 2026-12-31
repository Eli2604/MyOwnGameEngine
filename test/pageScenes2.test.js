// WP-PAGESCENES2 (FEAT-492's leftovers; the showcase audit's C2): camp.html's desk, monitors, chair and sandbags are
// library objects (buildings/parts/camp/desk, desk-monitor, desk-chair, sandbag: tools/authoring/makeCampDesk.mjs),
// the films' event sounds their films' data (scene.film.sound.events, audio/introSound.js eventSound), and the clouds
// page's light the world view's rule (render/skyLight.js). Each the same as the code it replaced (read from git at REV).
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as THREE from 'three';
import { oldModule } from '../scripts/creatureFigures/lib.mjs';
import { CAMP_DESK, CAMP_DESK_LOOKS, checkCampDesk, REV as DESK_REV } from '../tools/authoring/makeCampDesk.mjs';
import { readGlbMesh } from '../src/render/fileModels.js';
import { eventSound } from '../src/audio/introSound.js';
import { FILM_KINDS, filmOf, filmSound } from '../src/cinema/films.js';
import { sceneKeyOf } from '../src/files/filmScenes.js';
import { diskSceneFile } from '../src/files/sceneKeys.js';
import { skyState } from '../src/sim/sky.js';
import { sunColor } from '../src/render/sky.js';
import { skyLight, skyLightDir, skyLightColor, NIGHT_SKY_K } from '../src/render/skyLight.js';
import { CLOUD_SKY_UNIFORMS } from '../src/render/clouds.js';
import { PAGE_STAGES } from '../src/files/pageStages.js';

const ROOT = new URL('../', import.meta.url);
const REV = 'ddbd6704f';
const old = (p) => execFileSync('git', ['show', `${REV}:${p}`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 }).replace(/\r\n/g, '\n');
const now = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');
const has = (src, s, what) => assert.ok(src.includes(s), `${what}: the old code has ${s}`);
const CAMP = () => JSON.parse(now('public/examples/scenes/droneCamp/droneCamp.scene.json')).scene.camp;

test('the camp page\'s boxes: each library object\'s boxes the old code\'s, in its colours and roughness', () => {
  assert.equal(DESK_REV, REV);
  const O = old('src/editor/camp/stage.js');
  // the old materials (mat(c, r = 0.9)) the objects' looks
  has(O, 'const mat = (c, r = 0.9) => new THREE.MeshStandardMaterial({ color: c, roughness: r });', 'materials');
  const L = CAMP_DESK_LOOKS;
  has(O, `metal: mat('${L.metal.color}', ${L.metal.rough})`, 'metal');
  has(O, `desk: mat('${L.desk.color}', ${L.desk.rough})`, 'desk');
  has(O, `bag: mat('${L.bag.color}')`, 'bag');
  assert.equal(L.bag.rough, 0.9);
  const D = CAMP_DESK['buildings/parts/camp/desk'].boxes;
  const call = ([, [w, h, d], [x, y, z], ry, look], at = `${x}`, parent = 'desk') => `box(${w}, ${h}, ${d}, M.${look}, ${at}, ${y}, ${z}, ${ry}, ${parent});`;
  has(O, call(D[0]), 'the desk\'s top');
  assert.deepEqual([D[1][2][0], D[2][2][0]], [-1.05, 1.05]);
  has(O, `for (const x of [-1.05, 1.05]) ${call(D[1], 'x')}`, 'the legs');
  has(O, `${call(D[3])} // keyboard`, 'keyboard');
  has(O, `${call(D[4])} // mouse`, 'mouse');
  has(O, call(D[5]), 'the map\'s board');
  has(O, call(D[6]), 'the map\'s post');
  const [Mo] = CAMP_DESK['buildings/parts/camp/desk-monitor'].boxes;
  assert.deepEqual(Mo[2], [0, 0, 0]);
  has(O, `box(${Mo[1].join(', ')}, M.${Mo[4]}, x, y, 0.22, 0, desk);`, 'a monitor');
  has(O, 'const x = -0.62 + col * 0.62, y = 1.3 - row * 0.4;', 'the monitors\' places');
  const N = now('src/editor/camp/stage.js');
  assert.match(N, /const x = -0\.62 \+ col \* 0\.62, y = 1\.3 - row \* 0\.4;/);
  assert.match(N, /monitors\.push\(\{ x, y, z: 0\.22 \}\);/);
  for (const [i, B] of CAMP_DESK['buildings/parts/camp/desk-chair'].boxes.entries()) has(O, call(B, `${B[2][0]}`, 'chair'), `the chair's ${i}`);
  // a sandbag about its foot: the old stack's rows of three, 0.62 apart, a row 0.3 up, the box's middle at its half height
  const [SBx] = CAMP_DESK['buildings/parts/camp/sandbag'].boxes;
  const C = CAMP();
  const SB = C.sandbags;
  assert.equal(SBx[2][1], SBx[1][1] / 2);
  has(O, `box(${SBx[1].join(', ')}, M.bag, SB.at[0] + (i % ${SB.perRow}) * ${SB.step[0]}, ${SBx[2][1]} + Math.floor(i / ${SB.perRow}) * ${SB.step[1]}, SB.at[1], SB.ry);`, 'the sandbags');
  assert.deepEqual([C.objects.desk, C.objects.monitor, C.objects.chair, SB.object], Object.keys(CAMP_DESK).slice(0, 3).concat('buildings/parts/camp/sandbag'));
  // the page: no boxes, no materials of its own for them
  assert.ok(!/\bbox\(/.test(N) && !/const M = \{/.test(N), 'stage.js: no boxes and hand-made materials left');
  for (const s of ['placeFile(SB.object, bags)', 'placeFile(OBJ.desk, [{ x: 0, z: 0 }], desk)', 'placeFile(OBJ.chair, [{ x: 0, z: 0 }], chair)', 'placeFile(OBJ.monitor, monitors, desk)']) assert.ok(N.includes(s), s);
});

test('the camp page\'s objects: the stored files the boxes, point for point, their looks the library\'s', () => {
  assert.deepEqual(checkCampDesk(), []);
  for (const [id, D] of Object.entries(CAMP_DESK)) {
    const E = JSON.parse(now(`public/library/objects/${id}/entry.json`));
    assert.equal(E.id, id);
    const G = readGlbMesh(new Uint8Array(readFileSync(new URL(`public/library/objects/${id}/object.glb`, ROOT))));
    const names = [...new Set(D.boxes.map((b) => b[0]))];
    assert.deepEqual(G.regions.map((r) => r.name), names, `${id}: its pieces`);
    for (const r of G.regions) {
      // (its points' box against the old boxes' corners)
      const want = new THREE.Box3();
      for (const [, [w, h, d], [x, y, z], ry] of D.boxes.filter((b) => b[0] === r.name)) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d));
        m.position.set(x, y, z);
        m.rotation.y = ry;
        m.updateMatrixWorld(true);
        want.union(new THREE.Box3().setFromObject(m, true));
      }
      const got = new THREE.Box3();
      const v = new THREE.Vector3();
      for (const i of r.index) got.expandByPoint(v.fromArray(G.pos, i * 3));
      for (const k of ['min', 'max']) for (const a of ['x', 'y', 'z']) assert.ok(Math.abs(got[k][a] - want[k][a]) < 1e-4, `${id} ${r.name}: ${k}.${a} ${got[k][a]} against ${want[k][a]}`);
      const look = CAMP_DESK_LOOKS[D.boxes.find((b) => b[0] === r.name)[4]];
      assert.equal(r.look.kind, look.kind);
      assert.equal(r.look.draw.color, look.color);
      assert.equal(r.look.draw.rough, look.rough);
    }
  }
  // in the library's index, its folder listed
  const I = JSON.parse(now('public/library/objects/index.json'));
  for (const id of Object.keys(CAMP_DESK)) assert.ok(I.items.some((x) => x.id === id), `${id} in the index`);
  // the index LF as git stores it (WP-SUITEFIX3: a checkout with core.autocrlf writes it CRLF on disk; only an untracked index read as written)
  const eol = execFileSync('git', ['ls-files', '--eol', 'public/library/objects/index.json'], { cwd: ROOT, encoding: 'utf8' });
  if (eol.trim()) assert.match(eol, /^i\/lf\b/, 'the index LF in git');
  else assert.ok(!/\r\n/.test(readFileSync(new URL('public/library/objects/index.json', ROOT), 'utf8')), 'the index LF');
  assert.ok('buildings/parts/camp' in JSON.parse(now('public/library/layout.json')).folders, 'the folder in the library\'s layout');
});

/** Events of every kind the old switches knew, and some they did not (not a kraken's kind 'toString': the old table's lookup gave its Object method, the new none). */
function events() {
  const out = [null, {}, { type: 'shot' }, { type: 'explosion' }, { type: 'explosion', name: 'lightning' }, { type: 'explosion', name: 'mine' }, { type: 'breach' }, { type: 'glass' }, { type: 'windowGo' }, { type: 'cannon' }, { type: 'lightning' }, { type: 'roundShot' }, { type: 'kraken' }, { type: 'kraken', kind: 'nothing' }, { type: 'toString' }, { type: 'constructor' }, { type: 'rain' }];
  for (const kind of ['crack', 'surfaced', 'seized', 'flinched', 'mastSnapped', 'draggedUnder', 'submerged', 'fled']) out.push({ type: 'kraken', kind });
  return out;
}

test('the films\' event sounds: each film\'s events table sounds as the old switch did (intro and kraken the intro\'s, office and spell hall the office\'s)', async () => {
  const OLD = await oldModule(REV, 'src/audio/introSound.js');
  const kinds = { intro: OLD.introEventSound, kraken: OLD.introEventSound, office: OLD.officeEventSound, spellHall: OLD.officeEventSound };
  // the old player's options: the intro's and the kraken's the default (introEventSound), the office's and the spell hall's officeEventSound
  const OF = old('src/cinema/films.js');
  has(OF, 'sound: { eventSound: officeEventSound },', 'the office');
  has(OF, 'sound: { ambience: {}, eventSound: officeEventSound },', 'the spell hall');
  has(old('src/audio/introSound.js'), 'eventSound = introEventSound', 'the default');
  const scenes = { intro: diskSceneFile('intro').scene, kraken: FILM_KINDS.kraken.file.scene, office: FILM_KINDS.office.file.scene, spellHall: FILM_KINDS.spellHall.file.scene };
  for (const [k, f] of Object.entries(kinds)) {
    const S = filmOf(JSON.parse(JSON.stringify(scenes[k]))).sound;
    assert.ok(S.events && !('eventSound' in S), `${k}: its events table`);
    for (const e of events()) assert.equal(eventSound(S.events, e), f(e), `${k}: ${JSON.stringify(e)}`);
    // (a scene saved before its film carried them: its kind's file's)
    const bare = JSON.parse(JSON.stringify(scenes[k]));
    if (bare.film?.sound) delete bare.film.sound.events;
    assert.deepEqual(filmSound(FILM_KINDS[k], bare.film).events, S.events);
  }
  assert.deepEqual(sceneKeyOf(FILM_KINDS.intro.file, 'film').sound.events, FILM_KINDS.kraken.file.scene.film.sound.events, 'the kraken\'s the intro\'s');
  // the same ambience as before (the spell hall's none, the kraken's none)
  assert.deepEqual(filmOf(JSON.parse(JSON.stringify(scenes.spellHall))).sound.ambience, {});
  assert.ok(!filmOf(JSON.parse(JSON.stringify(scenes.kraken))).sound.ambience);
  // no switch left in code
  const src = now('src/audio/introSound.js') + now('src/cinema/films.js');
  assert.ok(!/introEventSound|officeEventSound|e\.type === 'cannon'/.test(src));
});

const W0 = { season: 'summer', sunshine: 1, fog: 0, clouds: 0.3, cloudKind: 'auto', rain: 0, lightning: 0, windSpeed: 6, windDir: 30 };
/** Weathers round the clock, three days (the moon's phases), clear and stormy. */
function weathers() {
  const out = [];
  for (const day of [10, 100, 190]) for (let h = 0; h < 24; h += 0.75) for (const w of [{}, { fog: 0.4 }, { rain: 10, lightning: 1 }]) out.push({ ...W0, ...w, time: h, day });
  return out;
}
const snap = (c) => c.toArray().map((x) => +x);
const eclipse = (S) => (S.sunLight ?? 1) !== 1 || (S.skyEl ?? S.sun.elevation) !== S.sun.elevation || (S.moon.light ?? S.moon.illumination) !== S.moon.illumination;

test('the world view\'s sky light: render/view.js applySky with render/skyLight.js lights as the old code did, to the bit', async () => {
  const { View: Old } = await oldModule(REV, 'src/render/view.js');
  const { View: New } = await import('../src/render/view.js');
  const run = (V, weather) => {
    const T = {
      dark: false, spaceT: 0, exposure: 1, renderer: { toneMappingExposure: 1 }, scene: { fog: null, background: null }, smoke: {}, volume: {},
      ocean: { uniforms: { uSky: { value: new THREE.Color() } } }, sun: new THREE.DirectionalLight(), hemi: new THREE.HemisphereLight(),
      skyR: {
        uniforms: { uZenith: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() } },
        group: { visible: true },
        set(S, grey, sky) {
          this.uniforms.uZenith.value.setRGB(0.3, 0.45, 0.8);
          this.uniforms.uHorizon.value.setRGB(0.62, 0.7, 0.82);
          sky.setRGB(0.55, 0.65, 0.78);
        },
      },
    };
    for (const k of ['setExposure', 'placeSun', 'lightDir']) T[k] = V.prototype[k];
    V.prototype.applySky.call(T, weather);
    const U = CLOUD_SKY_UNIFORMS;
    return { sun: [...snap(T.sun.color), T.sun.intensity], hemi: [...snap(T.hemi.color), T.hemi.intensity], exp: T.exposure, dayF: T.dayF, dir: T.lightDir(weather), cloud: [U.uCloudLight.value, U.uCloudGlow.value, U.uCloudLightDir.value, U.uCloudMarchDir.value].map((v) => v.toArray()), bg: snap(T.scene.background) };
  };
  let n = 0;
  for (const w of weathers()) {
    const a = run(Old, w), b = run(New, w);
    assert.deepEqual(b, a, JSON.stringify(w));
    n++;
  }
  assert.ok(n > 200);
  // the view keeps no copy of its own
  const V = now('src/render/view.js');
  assert.ok(!/const sunK = sunUp/.test(V) && !/const cloudK = night/.test(V) && /skyLight\(S, \{ light, nightHemi: NL\.hemi \}\)/.test(V));
  assert.equal(NIGHT_SKY_K, 0.05);
});

/** A page's applySky from its inline JS, made with the names it uses. */
function pageApplySky(html, env) {
  const i = html.indexOf('function applySky() {');
  const j = html.indexOf('\n}\n', i);
  assert.ok(i > 0 && j > i, 'the page\'s applySky');
  const names = Object.keys(env);
  return new Function(...names, `${html.slice(i, j + 2)}\nreturn applySky;`)(...names.map((k) => env[k]));
}

test('the clouds page\'s light: the shared rule\'s, as its old copy lit it (outside an eclipse and the sun\'s last half degree at -2°)', () => {
  const smooth = (a, b, x) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const STAGE = PAGE_STAGES.cloudsSky;
  const make = (html, W) => {
    const env = {
      THREE, skyState, sunColor, skyLight, skyLightDir, skyLightColor, smooth, W, SUN: STAGE.light.sun, NIGHT: STAGE.light.night,
      sun: new THREE.DirectionalLight(), hemi: new THREE.HemisphereLight(), renderer: { toneMappingExposure: 1 }, scene: { fog: null }, cloud: null,
      skyR: {
        uniforms: { uZenith: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() } },
        group: { visible: false },
        set() {
          this.uniforms.uZenith.value.setRGB(0.3, 0.45, 0.8);
          this.uniforms.uHorizon.value.setRGB(0.62, 0.7, 0.82);
          return new THREE.Color(0.55, 0.65, 0.78);
        },
      },
    };
    env.setCloudLight = (dir, light, z, h, low) => (env.cloud = [[...dir], snap(light), snap(z), snap(h), low]);
    const f = pageApplySky(html, env);
    f();
    return { sun: [...snap(env.sun.color), env.sun.intensity, ...env.sun.position.toArray()], hemi: [...snap(env.hemi.color), env.hemi.intensity], exp: env.renderer.toneMappingExposure, cloud: env.cloud, fog: [env.scene.fog.color.getHex(), env.scene.fog.density] };
  };
  const OLD = old('test/pages/clouds.html'), NEW = now('test/pages/clouds.html');
  const near = (a, b, at) => {
    if (Array.isArray(a)) return a.forEach((x, i) => near(x, b[i], `${at}[${i}]`));
    assert.ok(Math.abs(a - b) <= 1e-12 * Math.max(1, Math.abs(a)), `${at}: ${b} against ${a}`);
  };
  let n = 0;
  for (const w of weathers()) {
    const S = skyState(w);
    if (eclipse(S) || (S.sun.elevation > -2 && S.sun.elevation < -1.5)) continue;
    const a = make(OLD, { ...w }), b = make(NEW, { ...w });
    for (const k of Object.keys(a)) near(a[k], b[k], `${JSON.stringify(w)} ${k}`);
    n++;
  }
  assert.ok(n > 200, `${n} weathers`);
  // the page's night its stage's numbers (the old page's), no copy of the rule
  has(OLD, `const nightHemi = ${STAGE.light.night.hemi} + ${STAGE.light.night.moonHemi} * S.moon.illumination * smooth(${STAGE.light.night.moonUp.join(', ')}, S.moon.elevation);`, 'the night\'s sky light');
  has(OLD, `renderer.toneMappingExposure = 1 + ${STAGE.light.night.exposure} * (1 - dayF);`, 'the night\'s exposure');
  assert.ok(!/const sunK = sunUp/.test(NEW) && !/0xa9bde8/.test(NEW) && /skyLight\(S, \{ light, nightHemi/.test(NEW));
});
test('oldModule: an old file cached pointing at another checkout is written again, its helpers this one\'s (WP-SUITEFIX3)', async () => {
  // (a cache whose view.js lit another checkout\'s render/clouds.js left this one\'s CLOUD_SKY_UNIFORMS untouched: the sky light test\'s [1, 1, 1])
  const rev = execFileSync('git', ['rev-parse', REV], { cwd: ROOT, encoding: 'utf8' }).trim();
  const p = 'src/audio/introSound.js';
  const out = fileURLToPath(new URL(`scripts/creatureFigures/old/${rev}/${p}`, ROOT));
  const other = mkdtempSync(join(tmpdir(), 'oldModule-'));
  try {
    const here = pathToFileURL(fileURLToPath(ROOT)).href;
    const there = pathToFileURL(other + '/').href;
    const cached = old(p).replace(/(from\s*)(['"])\.\/([^'"]+)\2/g, (all, pre, q, s) => {
      mkdirSync(join(other, 'src/audio'), { recursive: true });
      writeFileSync(join(other, 'src/audio', s), '');
      return `${pre}${q}${there}src/audio/${s}${q}`;
    });
    assert.ok(cached.includes(there));
    mkdirSync(fileURLToPath(new URL('.', pathToFileURL(out))), { recursive: true });
    writeFileSync(out, cached);
    const M = await oldModule(rev, p);
    assert.equal(typeof M.introEventSound, 'function');
    const again = readFileSync(out, 'utf8');
    assert.ok(!again.includes(there) && again.includes(here), 'the cache written again with this checkout\'s helpers');
  } finally {
    rmSync(other, { recursive: true, force: true });
    rmSync(fileURLToPath(new URL(`scripts/creatureFigures/old/${rev}/`, ROOT)), { recursive: true, force: true });
  }
});
