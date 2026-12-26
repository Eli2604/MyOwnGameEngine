// FEAT-331 (WP-RAYREF): RayEngine's reference pictures beside the look bench's shots: a small scene exported as glTF
// with plain PBR, the camera matching, the ratio maths, the pictures' files, scripts/rayRef.mjs without RAYENGINE and
// its stats step end to end, the comparison page's third column.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { RAYREF, cameraOf, targetFrom, cameraArg, rayArgs, refFiles, toneMap, toneCurve, lumOf, resampleLum, gridStats, rectStats, compareStats, diffImage, srgbToLinear, linearToSrgb } from '../src/render/rayRef.js';
import { pbrOf, skipOf, nameWords, referenceScene, exportGltf, sunOf } from '../src/render/rayRefScene.js';
import { readPng, writePng, readPfm, writePfm } from '../scripts/rayRefImage.mjs';
import { main as rayRefMain, NO_BINARY, commandFor, parseArgs as rayRefArgs } from '../scripts/rayRef.mjs';
import { parseArgs as exportArgs, planExport } from '../scripts/rayRefExport.mjs';
import { compareRows } from '../src/render/lookBench.js';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const near = (a, b, e = 1e-3) => Math.abs(a - b) <= e;

// (GLTFExporter's JSON output reads its Blob through a FileReader: node has Blob but no FileReader)
if (typeof globalThis.FileReader === 'undefined') {
  globalThis.FileReader = class {
    readAsDataURL(blob) {
      blob.arrayBuffer().then((b) => {
        this.result = `data:application/octet-stream;base64,${Buffer.from(b).toString('base64')}`;
        this.onloadend?.();
      });
    }
    readAsArrayBuffer(blob) {
      blob.arrayBuffer().then((b) => {
        this.result = b;
        this.onloadend?.();
      });
    }
  };
}

/** A small scene: a lit standard box, a vertex-coloured Lambert ground, particles, a sea, a posed skinned strip, three instances. */
function smallScene() {
  const S = new THREE.Scene();
  S.fog = new THREE.Fog(0x8899aa, 50, 400);
  const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ name: 'red paint', color: 0xff0000, roughness: 0.3, metalness: 0.1, emissive: 0x112233, emissiveIntensity: 2 }));
  box.name = 'box';
  box.position.set(0, 0.5, 0);
  S.add(box);
  const gg = new THREE.PlaneGeometry(20, 20).rotateX(-Math.PI / 2);
  gg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(gg.attributes.position.count * 3).fill(0.5), 3));
  const ground = new THREE.Mesh(gg, new THREE.MeshLambertMaterial({ name: 'soil', color: 0x806040, vertexColors: true }));
  ground.name = 'ground';
  S.add(ground);
  const pts = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)), new THREE.PointsMaterial());
  pts.name = 'embers';
  S.add(pts);
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(50, 50), new THREE.MeshStandardMaterial({ name: 'waves' }));
  sea.name = 'seaSurface';
  S.add(sea);
  // (a strip of two bones, the second turned 90°: its tip baked where it is drawn)
  const sg = new THREE.BoxGeometry(0.2, 2, 0.2, 1, 4, 1).translate(0, 1, 0);
  const P = sg.attributes.position;
  const idx = [], wt = [];
  for (let i = 0; i < P.count; i++) {
    idx.push(P.getY(i) > 1 ? 1 : 0, 0, 0, 0);
    wt.push(1, 0, 0, 0);
  }
  sg.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(idx, 4));
  sg.setAttribute('skinWeight', new THREE.Float32BufferAttribute(wt, 4));
  const b0 = new THREE.Bone(), b1 = new THREE.Bone();
  b1.position.y = 1;
  b0.add(b1);
  const sk = new THREE.SkinnedMesh(sg, new THREE.MeshStandardMaterial({ name: 'skin' }));
  sk.name = 'figure';
  sk.position.set(3, 0, 0);
  sk.add(b0);
  sk.updateMatrixWorld(true);
  sk.bind(new THREE.Skeleton([b0, b1]));
  b1.rotation.z = Math.PI / 2;
  S.add(sk);
  const inst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.3), new THREE.MeshPhongMaterial({ name: 'stones', shininess: 30 }), 3);
  inst.name = 'stones';
  for (let i = 0; i < 3; i++) inst.setMatrixAt(i, new THREE.Matrix4().makeTranslation(-3 + i, 0.3, 2));
  S.add(inst);
  const sun = new THREE.DirectionalLight(0xfff2dd, 2.2);
  sun.position.set(10, 20, 5);
  sun.target.position.set(0, 0, 0);
  S.add(sun, sun.target);
  S.add(new THREE.HemisphereLight(0xdfeeff, 0x4a3f30, 1.1));
  const cam = new THREE.PerspectiveCamera(40, 1, 0.1, 1000);
  cam.position.set(10, 5, 10);
  cam.lookAt(0, 1, 0);
  S.add(cam);
  return { S, cam, sk };
}

test('pbrOf: three materials as plain PBR', () => {
  const s = pbrOf(new THREE.MeshStandardMaterial({ color: 0x00ff00, roughness: 0.25, metalness: 0.75, emissive: 0xffffff, emissiveIntensity: 0.5 }));
  assert.deepEqual(s.color, [0, 1, 0]);
  assert.equal(s.roughness, 0.25);
  assert.equal(s.metalness, 0.75);
  assert.deepEqual(s.emissive, [0.5, 0.5, 0.5]);
  assert.equal(s.approx, null);
  const ph = pbrOf(new THREE.MeshPhongMaterial({ shininess: 30 }));
  assert.ok(near(ph.roughness, Math.sqrt(RAYREF.export.phongRoughness.k / (30 + RAYREF.export.phongRoughness.k))));
  assert.equal(pbrOf(new THREE.MeshLambertMaterial()).roughness, 1);
  const basic = pbrOf(new THREE.MeshBasicMaterial({ color: 0x0000ff }));
  assert.ok(basic.unlit && basic.emissive[2] === 1 && basic.approx);
  const sh = pbrOf(new THREE.ShaderMaterial({ uniforms: { uColor: { value: new THREE.Color(0.2, 0.4, 0.6) } } }));
  assert.ok(sh.approx);
  assert.deepEqual(sh.color.map((v) => Math.round(v * 10) / 10), [0.2, 0.4, 0.6]);
  assert.deepEqual(pbrOf(new THREE.ShaderMaterial()).color, RAYREF.export.defaultColor);
  assert.ok(pbrOf(new THREE.MeshPhysicalMaterial({ transmission: 1 })).glass);
  assert.ok(pbrOf(new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.2 })).glass);
  // (a map with no image, a compressed one: not written, not claimed)
  assert.equal(pbrOf(new THREE.MeshStandardMaterial({ map: new THREE.Texture() })).map, null);
  const dt = new THREE.DataTexture(new Uint8Array(16), 2, 2);
  assert.equal(pbrOf(new THREE.MeshStandardMaterial({ map: dt, normalMap: dt })).normalMap, dt);
});

test('skipOf: particles, media, water and the sky left out by type and name words', () => {
  assert.deepEqual(nameWords('seaFoam-01 big_wave'), ['sea', 'foam', '01', 'big', 'wave']);
  const m = (name, mat = new THREE.MeshStandardMaterial()) => Object.assign(new THREE.Mesh(new THREE.BoxGeometry(), mat), { name });
  assert.equal(skipOf(new THREE.Points()), 'particles');
  assert.equal(skipOf(new THREE.Sprite()), 'particles');
  assert.equal(skipOf(new THREE.LineSegments()), 'particles');
  assert.equal(skipOf(m('seaSurface')), 'water');
  assert.equal(skipOf(m('waves')), 'water');
  assert.equal(skipOf(m('smokeColumn')), 'media');
  assert.equal(skipOf(m('skyDome')), 'sky');
  assert.equal(skipOf(m('x', new THREE.MeshStandardMaterial({ name: 'pondWater' }))), 'water');
  // (a word, not a part of one: a seat is no sea, a research desk neither)
  assert.equal(skipOf(m('seat')), null);
  assert.equal(skipOf(m('researchDesk')), null);
});

test('referenceScene and exportGltf: a small scene as glTF, its PBR, the sun, the camera, what was left out', async () => {
  const { S, cam } = smallScene();
  const ref = referenceScene(S, { camera: cam, target: [0, 1, 0], size: [1280, 720], info: { shot: 'test', tier: 'high' } });
  const what = Object.fromEntries(ref.missing.map((m) => [m.what, m]));
  assert.equal(what.particles.count, 1);
  assert.deepEqual(what.particles.names, ['embers']);
  assert.equal(what.water.count, 1);
  assert.equal(what.material, undefined, 'standard, Lambert and Phong map to plain PBR: no guess listed');
  // box, ground, figure, the 3 stones (one mesh each)
  assert.equal(ref.counts.meshes, 4);
  assert.equal(ref.counts.nodes, 6);
  assert.ok(near(ref.sun.direction[1], -20 / Math.hypot(10, 20, 5)));
  assert.equal(ref.sky.hemisphere.length, 1);
  assert.deepEqual([ref.sky.fog.near, ref.sky.fog.far], [50, 400]);

  // the posed figure: its tip turned with the second bone (round its joint at y 1: out to x -1, past the strip's 0.1 half width)
  const fig = ref.scene.children.find((c) => c.name === 'figure');
  const fp = fig.geometry.attributes.position;
  let minX = Infinity;
  for (let i = 0; i < fp.count; i++) minX = Math.min(minX, fp.getX(i));
  assert.ok(minX < -0.9, `baked pose (min x ${minX})`);
  // the instances share one geometry and material
  const stones = ref.scene.children.filter((c) => c.name === 'stones');
  assert.equal(stones.length, 3);
  assert.ok(stones.every((s) => s.geometry === stones[0].geometry && s.material === stones[0].material));
  assert.ok(near(stones[2].position.x, -1));

  const gltf = await exportGltf(ref.scene, GLTFExporter);
  assert.equal(gltf.asset.version, '2.0');
  const mats = Object.fromEntries(gltf.materials.map((m) => [m.name, m]));
  const red = mats['red paint'];
  assert.deepEqual(red.pbrMetallicRoughness.baseColorFactor, [1, 0, 0, 1]);
  assert.equal(red.pbrMetallicRoughness.roughnessFactor, 0.3);
  assert.equal(red.pbrMetallicRoughness.metallicFactor, 0.1);
  assert.ok(red.emissiveFactor.every((v, k) => near(v, Math.min(1, new THREE.Color(0x112233).toArray()[k] * 2), 1e-3)) || red.extensions?.KHR_materials_emissive_strength);
  assert.equal(mats.soil.pbrMetallicRoughness.roughnessFactor, 1);
  assert.ok(gltf.meshes.some((m) => m.primitives.some((p) => p.attributes.COLOR_0 != null)), 'the ground\'s vertex colours');
  assert.ok(!gltf.nodes.some((n) => n.name === 'embers' || n.name === 'seaSurface'));
  // the sun as a directional light, shining along the sun's direction (glTF: the node's -Z)
  const L = gltf.extensions.KHR_lights_punctual.lights;
  assert.equal(L.length, 1);
  assert.equal(L[0].type, 'directional');
  assert.ok(near(L[0].intensity, 2.2));
  const ln = gltf.nodes.find((n) => n.extensions?.KHR_lights_punctual);
  const ld = new THREE.Vector3(0, 0, -1).applyQuaternion(new THREE.Quaternion(...ln.rotation));
  ld.toArray().forEach((v, k) => assert.ok(near(v, ref.sun.direction[k]), `sun dir ${k}`));
  // the camera: where the shot's is, its fov, the picture's aspect, looking at the target
  assert.equal(gltf.cameras.length, 1);
  const C = gltf.cameras[0].perspective;
  assert.ok(near(C.yfov, THREE.MathUtils.degToRad(40)));
  assert.ok(near(C.aspectRatio, 1280 / 720));
  const cn = gltf.nodes.find((n) => n.camera === 0);
  assert.deepEqual(cn.translation, [10, 5, 10]);
  const t = targetFrom(cn.translation, cn.rotation, Math.hypot(10, 4, 10));
  t.forEach((v, k) => assert.ok(near(v, [0, 1, 0][k], 1e-3), `camera target ${k}: ${v}`));
  // the extras: the shot, the camera, the sky, what was left out
  const X = gltf.scenes[0].extras.rayRef;
  assert.equal(X.shot, 'test');
  assert.deepEqual(X.camera.target, [0, 1, 0]);
  assert.equal(X.missing.length, ref.missing.length);
});

test('referenceScene: far objects and the instance cap listed', () => {
  const S = new THREE.Scene();
  const far = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  far.name = 'farHill';
  far.position.set(RAYREF.export.maxDistance + 100, 0, 0);
  S.add(far);
  const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 5000);
  S.add(cam);
  const R = { ...RAYREF, export: { ...RAYREF.export, maxInstances: 2 } };
  const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial(), 5);
  inst.name = 'grass';
  for (let i = 0; i < 5; i++) inst.setMatrixAt(i, new THREE.Matrix4().makeTranslation(i, 0, -5));
  S.add(inst);
  const ref = referenceScene(S, { camera: cam }, R);
  const what = Object.fromEntries(ref.missing.map((m) => [m.what, m]));
  assert.equal(what.far.count, 1);
  assert.equal(what.instances.count, 3);
  assert.equal(what.sun.count, 1, 'no sun: said');
  assert.equal(ref.counts.nodes, 2);
  // (no target given: 10 m along the view)
  assert.deepEqual(ref.camera.target, [0, 0, -10]);
  assert.equal(sunOf(S), null);
});

test('the camera matching: cameraOf, targetFrom, cameraArg, the binary\'s arguments', () => {
  const c = cameraOf({ position: [54, 20, 64], target: [28, 1.5, 27], fov: 42, aspect: 16 / 9 });
  assert.equal(cameraArg(c), '54,20,64,28,1.5,27');
  assert.throws(() => cameraOf({ position: [0, 0], target: [0, 0, 0], fov: 40 }));
  assert.throws(() => cameraOf({ position: [0, 0, 0], target: [0, 0, 1], fov: 0 }));
  // a three camera looking at a point: the point back from its quaternion
  const cam = new THREE.PerspectiveCamera();
  cam.position.set(54, 20, 64);
  cam.lookAt(28, 1.5, 27);
  const d = Math.hypot(26, 18.5, 37);
  targetFrom([54, 20, 64], cam.quaternion.toArray(), d).forEach((v, k) => assert.ok(near(v, [28, 1.5, 27][k]), `${k}: ${v}`));
  const args = rayArgs({ scene: 'a.gltf', camera: c, fov: 42, width: 1280, height: 720, output: 'a.pfm' });
  assert.equal(args[0], 'a.gltf');
  assert.deepEqual(args.slice(args.indexOf('--mode'), args.indexOf('--mode') + 2), ['--mode', 'reference']);
  assert.equal(args[args.indexOf('--camera') + 1], '54,20,64,28,1.5,27');
  assert.equal(args[args.indexOf('--frames') + 1], String(RAYREF.rayengine.frames));
  assert.equal(args[args.indexOf('--output') + 1], 'a.pfm');
  assert.ok(args.includes('--headless'));
  assert.throws(() => rayArgs({ scene: 'a.gltf' }), /no value/);
  // the command from an export's notes: its camera, fov and size
  const t = { shot: 'pasture', tier: 'high', dir: 'D', gltf: 'D/pasture-high.gltf' };
  const cmd = commandFor(t, { camera: c, size: [640, 360] }, { frames: 32 }, 'C:/re/rayengine.exe');
  assert.equal(cmd.exe, 'C:/re/rayengine.exe');
  assert.equal(cmd.args[cmd.args.indexOf('--width') + 1], '640');
  assert.equal(cmd.args[cmd.args.indexOf('--height') + 1], '360');
  assert.equal(cmd.args[cmd.args.indexOf('--fov') + 1], '42');
  assert.equal(cmd.args[cmd.args.indexOf('--frames') + 1], '32');
  assert.equal(cmd.args[cmd.args.indexOf('--output') + 1], path.join('D', 'pasture-high.pfm'));
});

test('the ratio maths: grid, shade and sun, ratios to the reference, regions, the difference picture', () => {
  const w = 8, h = 4;
  // ours: the left half lit (1.0), the right half in shade (0.2)
  const ours = new Float32Array(w * h).map((_, i) => (i % w < 4 ? 1 : 0.2));
  const R = { ...RAYREF, stats: { ...RAYREF.stats, grid: [2, 1] } };
  const so = gridStats(ours, w, h, { grid: [2, 1], regions: { left: [0, 0, 0.5, 1] } }, R);
  assert.equal(so.cells.length, 2);
  assert.ok(near(so.cells[0].mean, 1) && near(so.cells[1].mean, 0.2));
  assert.ok(near(so.all.mean, 0.6));
  assert.ok(near(so.all.shadow, 0.2), 'the whole picture: shade 0.2 beside sun 1');
  assert.equal(so.cells[0].shadow, 1, 'one light in a cell: 1');
  assert.ok(near(so.regions.left.mean, 1));
  // the reference twice as bright everywhere: luminance 0.5, but the light falls the same (rel 1) and the shadow ratio 1
  const ref2 = ours.map((v) => v * 2);
  const c2 = compareStats(so, gridStats(ref2, w, h, { grid: [2, 1], regions: { left: [0, 0, 0.5, 1] } }, R), R);
  assert.ok(near(c2.all.lum, 0.5));
  assert.ok(near(c2.all.rel, 1) && near(c2.all.shadow, 1) && c2.all.ok);
  assert.equal(c2.matched, 2);
  assert.ok(near(c2.regions.left.lum, 0.5));
  // the reference's shade brighter (more bounce light): our shadow ratio under 1, our shade cell darker where it falls
  const ref3 = new Float32Array(w * h).map((_, i) => (i % w < 4 ? 1 : 0.5));
  const c3 = compareStats(so, gridStats(ref3, w, h, { grid: [2, 1] }, R), R);
  assert.ok(near(c3.all.shadow, 0.2 / 0.5));
  assert.ok(c3.cells[1].rel < 1 && c3.cells[0].rel > 1);
  assert.ok(!c3.all.ok);
  assert.throws(() => compareStats(so, gridStats(ref3, w, h, { grid: [4, 1] }, R), R), /grid/);
  // the quantiles: 10 values 1..10, shade the lowest fifth's mean, sun the top fifth's
  const q = rectStats(Float32Array.from({ length: 10 }, (_, i) => i + 1), 10, [0, 0, 10, 1]);
  assert.ok(near(q.shade, 1.5) && near(q.sun, 9.5) && near(q.shadow, 1.5 / 9.5) && near(q.mean, 5.5));
  // the difference picture: equal grey, darker blue, brighter red
  const D = diffImage(Float32Array.from([0.5, 0.25, 1]), Float32Array.from([0.5, 0.5, 0.5]), 3, 1, { range: 1 });
  assert.deepEqual([...D.slice(0, 4)], [128, 128, 128, 255]);
  assert.ok(D[6] === 255 && D[4] === 0, 'a stop darker: blue');
  assert.ok(D[8] === 255 && D[10] === 0, 'a stop brighter: red');
  // resampling a reference of another size
  const big = new Float32Array(16 * 8).map((_, i) => (i % 16 < 8 ? 1 : 0.2));
  assert.deepEqual([...resampleLum(big, 16, 8, 8, 4)], [...ours]);
});

test('the pictures: the tone map, luminance, PNG and PFM round trips', () => {
  assert.equal(toneCurve(0), 0);
  assert.ok(toneCurve(1, 'aces') > 0.75 && toneCurve(1, 'aces') < 0.85);
  assert.equal(toneCurve(1, 'reinhard'), 0.5);
  assert.equal(toneCurve(2, 'linear'), 1);
  assert.throws(() => toneCurve(1, 'nope'));
  for (const v of [0, 0.002, 0.2, 0.8, 1]) assert.ok(near(srgbToLinear(linearToSrgb(v)), v, 1e-6));
  const rgb = Float32Array.from([0, 0, 0, 1, 1, 1, 0.18, 0.18, 0.18, 4, 0, 0]);
  const px = toneMap(rgb, 2, 2, { curve: 'reinhard', exposure: 1 });
  assert.deepEqual([...px.slice(0, 4)], [0, 0, 0, 255]);
  assert.equal(px[4], Math.round(255 * linearToSrgb(0.5)));
  const lum = lumOf(px, 2, 2);
  assert.ok(near(lum[1], 0.5, 0.005), `white through reinhard: ${lum[1]}`);
  assert.ok(near(lum[3], RAYREF.stats.luma[0] * 0.8, 0.005), 'red: its weight');
  // PNG
  const png = writePng(2, 2, px);
  const back = readPng(png);
  assert.deepEqual([back.width, back.height, back.channels], [2, 2, 4]);
  assert.deepEqual([...back.data], [...px]);
  // PFM: rows bottom up in the file, top first in memory
  const pfm = readPfm(writePfm(2, 2, rgb));
  assert.deepEqual([pfm.width, pfm.height], [2, 2]);
  assert.deepEqual([...pfm.data].map((v) => Math.round(v * 100) / 100), [...rgb].map((v) => Math.round(v * 100) / 100));
  const raw = writePfm(2, 2, rgb);
  const head = Buffer.from('PF\n2 2\n-1.0\n').length;
  assert.equal(raw.readFloatLE(head), Math.fround(0.18),'the first row in the file is the bottom one');
  assert.deepEqual(refFiles('pasture', 'high'), { gltf: 'pasture-high.gltf', meta: 'pasture-high.ref.json', pfm: 'pasture-high.pfm', png: 'pasture-high.png', stats: 'pasture-high.stats.json', diff: 'pasture-high-diff.png' });
});

test('the scripts\' arguments and the export\'s plan', () => {
  assert.throws(() => exportArgs([]), /--shot/);
  assert.throws(() => exportArgs(['--shot', 'nope']), /no shot/);
  assert.throws(() => exportArgs(['--shot', 'pasture', '--tier', 'nope']), /no tier/);
  const o = exportArgs(['--shot', 'pasture,coast', '--tier', 'low', '--run', 'r1', '--out', 'x']);
  assert.deepEqual([o.shots, o.tier, o.run], [['pasture', 'coast'], 'low', 'r1']);
  const plan = planExport(o, ROOT);
  assert.equal(plan.length, 2);
  assert.equal(path.relative(ROOT, plan[0].gltf), path.join('x', 'r1', 'ref', 'pasture-low.gltf'));
  assert.ok(plan[0].url.includes('bench=pasture') && plan[0].url.includes('tier=low'));
  const r = rayRefArgs(['--shot', 'pasture', '--frames', '64', '--stats-only', '--export']);
  assert.deepEqual([r.frames, r.statsOnly, r.export], [64, true, true]);
  assert.throws(() => rayRefArgs(['--shot', 'pasture', '--frames', '0']), /frames/);
});

test('rayRef without RAYENGINE: says so and stops cleanly', async () => {
  const out = [];
  assert.equal(await rayRefMain(['--shot', 'pasture'], { env: {}, log: (s) => out.push(s) }), 0);
  assert.deepEqual(out, [NO_BINARY]);
  assert.match(NO_BINARY, /RAYENGINE is not set/);
  // (no arguments at all: the same)
  assert.equal(await rayRefMain([], { env: {}, log: () => {} }), 0);
  // the script itself, run with RAYENGINE out of its environment
  const env = { ...process.env };
  delete env.RAYENGINE;
  const p = spawnSync(process.execPath, [path.join(ROOT, 'scripts/rayRef.mjs'), '--shot', 'pasture'], { env, encoding: 'utf8', timeout: 60e3 });
  assert.equal(p.status, 0, p.stderr);
  assert.match(p.stdout, /RAYENGINE is not set/);
  // a RAYENGINE naming no file: an error, not a run
  await assert.rejects(rayRefMain(['--shot', 'pasture'], { env: { RAYENGINE: path.join(os.tmpdir(), 'no-such-rayengine.exe') }, log: () => {} }), /no such file/);
});

test('rayRef --stats-only: the reference beside the run\'s picture, run.json\'s references, the page\'s third column', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rayref-'));
  try {
    const run = path.join(tmp, 'r1');
    fs.mkdirSync(path.join(run, 'ref'), { recursive: true });
    const w = 16, h = 8;
    // ours: the left half lit, the right half in shade (sRGB 255 / 60); the reference: its shade brighter
    const ours = new Uint8Array(w * h * 4).map((_, i) => (i % 4 === 3 ? 255 : (i >> 2) % w < 8 ? 255 : 60));
    fs.writeFileSync(path.join(run, 'pasture-high.png'), writePng(w, h, ours));
    fs.writeFileSync(path.join(run, 'run.json'), JSON.stringify({ dir: 'r1', label: 'r1', pictures: [{ shot: 'pasture', tier: 'high', file: 'pasture-high.png' }] }));
    const hdr = new Float32Array(w * h * 3).map((_, i) => ((i / 3) | 0) % w < 8 ? 4 : 0.4);
    fs.writeFileSync(path.join(run, 'ref', 'pasture-high.pfm'), writePfm(w, h, hdr));
    fs.writeFileSync(path.join(run, 'ref', 'pasture-high.ref.json'), JSON.stringify({ shot: 'pasture', tier: 'high', size: [w, h], camera: cameraOf({ position: [90, 4.5, 78], target: [52, 1.2, 50], fov: 50 }), sky: { exposure: 1 }, missing: [{ what: 'water', why: 'named water', count: 1 }] }));
    const log = [];
    assert.equal(await rayRefMain(['--shot', 'pasture', '--run', 'r1', '--out', tmp, '--stats-only'], { env: {}, log: (s) => log.push(s) }), 0);
    const R = JSON.parse(fs.readFileSync(path.join(run, 'run.json'), 'utf8'));
    assert.equal(R.references.length, 1);
    const e = R.references[0];
    assert.equal(e.png, 'ref/pasture-high.png');
    assert.equal(e.stats, 'ref/pasture-high.stats.json');
    assert.equal(e.missing[0].what, 'water');
    assert.ok(e.all.shadow < 1, `our shade darker than the reference's (${e.all.shadow})`);
    const S = JSON.parse(fs.readFileSync(path.join(run, 'ref', 'pasture-high.stats.json'), 'utf8'));
    assert.equal(S.ratio.cells.length, RAYREF.stats.grid[0] * RAYREF.stats.grid[1]);
    const P = readPng(fs.readFileSync(path.join(run, 'ref', 'pasture-high.png')));
    assert.deepEqual([P.width, P.height], [w, h]);
    assert.ok(fs.existsSync(path.join(run, 'ref', 'pasture-high-diff.png')));
    // again: replaced, not added
    await rayRefMain(['--shot', 'pasture', '--run', 'r1', '--out', tmp, '--stats-only'], { env: {}, log: () => {} });
    assert.equal(JSON.parse(fs.readFileSync(path.join(run, 'run.json'), 'utf8')).references.length, 1);
    // the comparison page's rows: the reference from the after run
    const rows = compareRows({ dir: 'r0', pictures: [] }, R, { tier: 'high', group: 'outdoor' });
    const row = rows.find((x) => x.shot === 'pasture');
    assert.equal(row.ref.png, 'r1/ref/pasture-high.png');
    assert.equal(row.ref.stats, 'r1/ref/pasture-high.stats.json');
    assert.equal(rows.find((x) => x.shot === 'coast').ref, null);
    // --dry: the command with the export's camera and size
    const dry = [];
    await rayRefMain(['--shot', 'pasture', '--run', 'r1', '--out', tmp, '--dry'], { env: {}, log: (s) => dry.push(s) });
    assert.ok(dry.some((s) => s.includes('--camera 90,4.5,78,52,1.2,50') && s.includes('--width 16')), dry.join('\n'));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('the comparison page shows the reference column; nothing of RayEngine in the repo', () => {
  const js = fs.readFileSync(path.join(ROOT, 'tools/lookBench.js'), 'utf8');
  assert.match(js, /refSide\(r\.ref\)/);
  assert.match(fs.readFileSync(path.join(ROOT, 'tools/lookBench.html'), 'utf8'), /id="hr"/);
  assert.equal(RAYREF.rayengine.licence, 'Apache-2.0');
  assert.ok(!fs.existsSync(path.join(ROOT, 'src/vendor/rayengine')));
});
