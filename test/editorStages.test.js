import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import * as THREE from 'three';
import { LightRig, RigPointLight, theRig } from '../src/render/lightRig.js';
import { STUDIO, stageIfMade } from '../src/render/stage.js';

// The editor's one stage (PLAN3 EJ; render/stage.js): every editor view that shows one thing on its
// own draws through one renderer, lit by one studio that is the world's light.

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const srcFiles = (dir = 'src') => {
  const out = [];
  for (const e of readdirSync(new URL(`../${dir}/`, import.meta.url), { withFileTypes: true })) {
    if (e.isDirectory()) out.push(...srcFiles(`${dir}/${e.name}`));
    else if (e.name.endsWith('.js')) out.push(`${dir}/${e.name}`);
  }
  return out;
};
// the editor's views and the labs: drawn by the stage
const STAGES = ['src/rig/stage.js', 'src/objects/stage.js', 'src/editor/groups/stage.js', 'src/editor/camp/stage.js', 'src/editor/modelLibraryUi.js', 'faces.html', 'creatures.html'];

test('two WebGLRenderers in src/: the world\'s (render/view.js) and the editor\'s stage (render/stage.js); the labs make none', () => {
  const made = srcFiles().filter((f) => /new THREE\.WebGLRenderer\(/.test(read(f)));
  assert.deepEqual(made.sort(), ['src/render/stage.js', 'src/render/view.js']);
  for (const p of ['faces.html', 'creatures.html']) assert.ok(!/WebGLRenderer\(/.test(read(p)), p);
});

test('the stages draw through the stage: no light, exposure, tone mapping or environment of their own', () => {
  for (const p of STAGES) {
    const s = read(p);
    assert.ok(/editorStage\(\)/.test(s), `${p}: through editorStage()`);
    for (const re of [/new THREE\.(HemisphereLight|DirectionalLight|AmbientLight|PointLight|SpotLight)\(/, /toneMappingExposure\s*=/, /toneMapping\s*=/, /PMREMGenerator/, /shadowMap\.type\s*=/])
      assert.ok(!re.test(s), `${p}: ${re}`);
  }
});

test('no three.js point or spot light anywhere in src/ but the rig\'s own: the vehicles\' flashes and glows are stand-ins', () => {
  const bad = srcFiles().filter((f) => f !== 'src/render/lightRig.js' && /new THREE\.(PointLight|SpotLight)\(/.test(read(f)));
  assert.deepEqual(bad, []);
});

test("the studio is the world's light: its exposure, its sun's colour and strength, its hemisphere's share with the image-based light, its environment's strength", async () => {
  const view = read('src/render/view.js');
  const { iblHemiShare } = await import('../src/render/view.js');
  assert.ok(view.includes(`this.renderer.toneMappingExposure = ${STUDIO.exposure.toFixed(1)};`), 'the exposure');
  assert.ok(view.includes('this.renderer.toneMapping = THREE.ACESFilmicToneMapping;'));
  const sun = view.match(/this\.sun = new THREE\.DirectionalLight\(0x([0-9a-f]+), ([\d.]+)\)/);
  assert.equal(parseInt(sun[1], 16), STUDIO.key.color);
  assert.equal(+sun[2], STUDIO.key.intensity);
  const hemi = view.match(/this\.hemi = new THREE\.HemisphereLight\(0x([0-9a-f]+), 0x([0-9a-f]+), ([\d.]+)\)/);
  assert.equal(parseInt(hemi[1], 16), STUDIO.fill.sky);
  assert.equal(parseInt(hemi[2], 16), STUDIO.fill.ground);
  assert.ok(Math.abs(+hemi[3] * iblHemiShare(1) - STUDIO.fill.intensity) < 1e-9);
  assert.ok(view.includes(`this.scene.environmentIntensity = ibl ? ${STUDIO.env} : 0;`), 'the environment');
  // the grade: post.js GRADE's contrast and saturation
  const post = read('src/render/post.js');
  const c = +post.match(/uContrast: \{ value: ([\d.]+) \}/)[1], s = +post.match(/uSaturation: \{ value: ([\d.]+) \}/)[1];
  assert.equal(STUDIO.grade, `contrast(${c}) saturate(${s})`);
});

test('the stage is made only when a view asks for it (node: none)', () => {
  assert.equal(stageIfMade(), null);
});

test('one light rig moved from scene to scene: it lights the stand-ins under the scene it was retargeted to, and only those', () => {
  const studio = new THREE.Group();
  const before = theRig();
  const rig = new LightRig(studio, null, { counts: STUDIO.lights, hook: false, register: false });
  assert.equal(theRig(), before, 'not the page\'s rig');
  assert.equal(rig.point.length, STUDIO.lights.point);
  assert.equal(rig.spot.length, STUDIO.lights.spot);
  const cam = new THREE.PerspectiveCamera();
  const A = new THREE.Scene(), B = new THREE.Scene();
  const flash = new RigPointLight(0xffb060, 60, 18, 2);
  flash.position.set(1, 1, 0);
  A.add(flash);
  const frame = (scene) => {
    if (studio.parent !== scene) scene.add(studio);
    rig.retarget(scene, cam);
    scene.updateMatrixWorld();
    cam.updateMatrixWorld();
    rig.nextFrame();
    rig.update();
  };
  frame(A);
  assert.equal(rig.stats().point.used, 1, 'lit in its scene');
  assert.equal(rig.point.find((s) => s.src === flash).l.intensity, 60);
  assert.equal(rig.space, A, "the one-offs in the scene's space");
  frame(B);
  assert.equal(rig.stats().point.used, 0, 'not in another');
  assert.equal(studio.parent, B);
  frame(A);
  assert.equal(rig.stats().point.used, 1, 'and again in its own');
  // (a clone keeps its light: a vehicle's mesh copied)
  const c = flash.clone();
  assert.equal(c.intensity, 60);
  assert.equal(c.distance, 18);
  assert.equal(c.color.getHex(), 0xffb060);
  rig.dispose();
  assert.equal(studio.children.length, 0);
});

test('the stage is freed with the editor (its life) and the model library\'s pictures are queued through it', () => {
  const ed = read('src/editor/editor.js');
  assert.ok(/this\.life\.own\(\{ dispose: \(\) => disposeEditorStage\(\) \}\)/.test(ed));
  const ml = read('src/editor/modelLibraryUi.js');
  assert.ok(/return editorStage\(\)\.thumb\(object/.test(ml));
  assert.ok(/await renderThumb\(/.test(ml), 'awaited');
});
