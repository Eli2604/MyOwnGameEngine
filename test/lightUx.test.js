// WP-LIGHTUX (round 350, FEAT-452; the user's 2026-12-30: "How does the scene editor allow for placement of lights,
// didn't find a button? ... and is it uniform implemented with the human.html?"): the 💡 Light button places a light where
// you click; every light is drawn as an icon you click to select (it has no voxels); a directional light's aim handle and
// cone rim set its pan, tilt and cone; human.html's studio lights are lights of the same model, with the same panel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';
const LIGHT = (await import('../src/models/fileModel.js')).fileModel('light');
import RULES from '../src/files/rules/lightUx.json' with { type: 'json' };
import { dirOf, panTiltOf, aimAt, coneAt, iconScale, placedLight, studioLights, studioDir, toLocalDir, toWorldDir } from '../src/render/lightAim.js';
import { rotationMatrix } from '../src/models/composite.js';
import { LightTool } from '../src/editor/lightTool.js';
import { LightMarkers, iconOf } from '../src/editor/lightMarkers.js';
import { lightParamFolders, lightPanelKeys } from '../src/editor/lightPanel.js';
import { scenePlans } from '../src/editor/assistantSceneTools.js';

installFakeDom();
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const near = (a, b, eps = 1e-6, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg ?? ''} ${a} ≈ ${b}`);

/** A fake lil-gui: folders and controllers recorded. */
function fakeGui() {
  const all = [];
  const make = (title) => {
    const f = { name: title, folders: [], ctrls: [] };
    f.addFolder = (t) => {
      const c = make(t);
      f.folders.push(c);
      return c;
    };
    const ctrl = (obj, prop, args) => {
      const c = {
        obj, prop, args, label: prop, shown: obj[prop],
        name(n) { this.label = n; return this; },
        onChange(fn) { this.change = fn; return this; },
        onFinishChange(fn) { this.finishChange = fn; return this; },
        updateDisplay() { this.shown = obj[prop]; return this; },
        close() {},
      };
      f.ctrls.push(c);
      all.push(c);
      return c;
    };
    f.add = (obj, prop, ...args) => ctrl(obj, prop, args);
    f.addColor = (obj, prop) => ctrl(obj, prop, ['color']);
    f.title = (t) => (f.heading = t);
    f.close = () => {};
    return f;
  };
  const gui = make('Properties');
  gui.all = all;
  return gui;
}

/** A fake Edit world: the scene, its world (lights, origins), a camera looking at them. */
function setup({ lights = [], objects = [] } = {}) {
  const h = 0.1;
  const scene = { name: 'Lights', world: { size: [20, 10, 20], h }, objects };
  const world = { h, lights, origins: [], owner: [], mat: [], objectTree: [] };
  objects.forEach((o, i) => (world.origins[i] = [o.x, h + (typeof o.y === 'number' ? o.y : 0), o.z]));
  const camera = new THREE.PerspectiveCamera(50, 800 / 600, 0.1, 200);
  camera.position.set(10, 6, -4);
  camera.lookAt(10, 2, 10);
  camera.updateMatrixWorld(true);
  let nextHit = null;
  const canvas = { style: {}, addEventListener() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) };
  const root = new THREE.Group();
  const view = { root, camera, raycaster: new THREE.Raycaster(), renderer: { domElement: canvas }, pick: () => nextHit, controls: { enabled: true }, sceneLights: { items: [] } };
  const sceneTools = document.createElement('div');
  const ed = {
    ctx: { view, scene, sim: { world } },
    mode: 'edit',
    sceneTools,
    palette: { hidden: false },
    hints: [],
    snapshots: 0,
    rebuilt: 0,
    redraws: 0,
    sel: -1,
    setHint(t) { this.hints.push(t); },
    entries: () => scene.objects.map((node, i) => ({ node, parent: -1, end: i + 1 })),
    node() { return scene.objects[this.sel] ?? null; },
    snapshot() { this.snapshots++; },
    selectNode(n) { this.sel = scene.objects.indexOf(n); return this.sel; },
    rebuild() { this.rebuilt++; },
    redrawProps() { this.redraws++; },
    commitLight() { this.committed = (this.committed ?? 0) + 1; },
    select(i) { this.sel = i; },
    setMode: async (m) => (ed.mode = m),
  };
  /** The screen point (client px) of a point in the world (the root's frame). */
  const screenOf = (p) => {
    const v = new THREE.Vector3(...p).project(camera);
    return { clientX: ((v.x + 1) / 2) * 800, clientY: ((1 - v.y) / 2) * 600, button: 0 };
  };
  return { ed, scene, world, view, screenOf, aim: (point) => (nextHit = point ? { point, voxel: -1 } : null) };
}

test('the 💡 Light button is in the sub navigation; while on, its settings are in Properties (the light panel)', async () => {
  const { ed } = setup();
  const tool = new LightTool(ed);
  assert.ok(ed.sceneTools.contains?.(tool.btn) ?? tool.bar.children[0] === tool.btn, 'the button is in the scene tools');
  assert.ok(tool.btn.textContent.includes('💡 Light'));
  await tool.start();
  assert.ok(tool.active);
  assert.ok(tool.btn.classList.contains('on'));
  const gui = fakeGui();
  tool.folder(gui);
  const props = gui.all.map((c) => c.prop);
  for (const k of ['mode', 'kind', 'colour', 'intensity', 'range', 'cone', 'pan', 'tilt', 'height', 'castShadow']) assert.ok(props.includes(k), `${k} in the tool's Properties`);
  assert.ok(!props.includes('name'), 'a new light gets the model’s name');
});

test('the button places a light where you click: on a surface its height above, or at the point clicked', async () => {
  const { ed, scene, aim } = setup();
  const tool = new LightTool(ed);
  await tool.start();
  tool.style.kind = 'directional';
  tool.style.colour = '#ff8800';
  aim([4, 0.1, 6]);
  assert.equal(tool.click({ clientX: 10, clientY: 10 }), true);
  assert.equal(scene.objects.length, 1);
  const o = scene.objects[0];
  assert.equal(o.type, 'light');
  assert.equal(o.x, 4);
  assert.equal(o.z, 6);
  assert.equal(o.y, undefined, 'on the ground: it sits there');
  assert.equal(o.params.height, RULES.placing.height);
  assert.equal(o.params.kind, 'directional');
  assert.equal(o.params.colour, '#ff8800');
  assert.equal(ed.snapshots, 1, 'one undo step');
  assert.equal(ed.sel, 0, 'selected');
  assert.equal(ed.rebuilt, 1);
  assert.ok(!tool.active, 'the tool goes off');
  // at the point clicked: the bulb there
  const p = placedLight({ point: [3, 2, 5] }, { kind: 'omni' }, { mode: 'point', h: 0.1 });
  near(p.y + p.params.height, 2, 1e-9, 'the bulb at the point');
  // every param of the model there
  for (const k of Object.keys(LIGHT.params)) assert.ok(k in p.params, k);
});

test('a click on a light’s icon selects it (an inert light: no voxels)', () => {
  const node = { type: 'light', params: { ...Object.fromEntries(Object.entries(LIGHT.params).map(([k, s]) => [k, s.value])), kind: 'omni' }, x: 10, z: 10, rotation: 0 };
  const L = { owner: 0, kind: 'omni', p: [10, 2.6, 10], dir: [0, -1, 0], cone: 0.4, colour: '#ffffff' };
  const { ed, screenOf } = setup({ lights: [L], objects: [node] });
  const M = new LightMarkers(ed);
  M.draw();
  assert.equal(M.icons.length, 1);
  assert.ok(M.group.visible, 'shown in Edit world');
  assert.equal(M.click(screenOf(L.p)), true, 'the click is taken');
  assert.equal(ed.sel, 0, 'its object selected');
  // a click elsewhere: not taken
  ed.sel = -1;
  assert.equal(M.click({ clientX: 5, clientY: 5, button: 0 }), false);
  // hidden in Play
  ed.mode = 'play';
  M.setMode('play');
  assert.equal(M.group.visible, false);
});

test('the aim handle sets pan and tilt; the cone’s rim sets the cone', () => {
  const params = { ...Object.fromEntries(Object.entries(LIGHT.params).map(([k, s]) => [k, s.value])), kind: 'directional', pan: 0, tilt: 45, cone: 50 };
  const node = { type: 'light', params, x: 5, z: 5, rotation: 0 };
  const L = { owner: 0, kind: 'directional', p: [5, 2.6, 5], dir: dirOf(0, 45), cone: 0.43, colour: '#ffffff' };
  const { ed } = setup({ lights: [L], objects: [node] });
  ed.sel = 0;
  const M = new LightMarkers(ed);
  M.draw();
  const S = M.selectedLight();
  assert.ok(S?.L, 'the selected light found');
  // aimed at a point straight along +x, level: pan 90, tilt 0
  let r = M.applyHandle({ handle: 'aim', icon: M.icons[0], ...S }, [9, 2.6, 5]);
  near(r.pan, 90, 0.05, 'pan');
  near(r.tilt, 0, 0.05, 'tilt');
  assert.equal(node.params.pan, r.pan);
  near(L.dir[0], 1, 1e-6, 'the world light follows live');
  // aimed down at 45° towards -z: pan ±180, tilt 45
  r = M.applyHandle({ handle: 'aim', icon: M.icons[0], ...S }, [5, 0.6, 3]);
  near(Math.abs(r.pan), 180, 0.05);
  near(r.tilt, 45, 0.05);
  // the cone: a rim point 30° off the beam is a cone of 60° across
  const D = L.dir;
  const off = new THREE.Vector3(...D).applyAxisAngle(new THREE.Vector3(1, 0, 0), (30 * Math.PI) / 180);
  r = M.applyHandle({ handle: 'cone', icon: M.icons[0], ...S }, [L.p[0] + off.x * 2, L.p[1] + off.y * 2, L.p[2] + off.z * 2]);
  assert.equal(r.cone, 60);
  near(L.cone, (30 * Math.PI) / 180, 1e-6, 'the world light’s half angle');
  // clamped to the model's range
  assert.equal(coneAt([0, 0, 0], [0, 0, 1], [0, 0, -1]), LIGHT.params.cone.max);
  // a turned light: the pan is in its own frame
  const R = rotationMatrix(90);
  const a = aimAt([0, 0, 0], [0, 0, 5], R);
  const w = toWorldDir(dirOf(a.pan, a.tilt), R);
  near(w[2], 1, 1e-3, 'aims where it was dragged');
  near(toLocalDir(toWorldDir([0.3, 0.2, 0.9], R), R)[0], 0.3, 1e-9);
  // the drag's end: one undo step
  M.drag = { handle: 'aim', icon: M.icons[0], ...S };
  M.endDrag();
  assert.equal(ed.committed, 1);
});

test('pan and tilt round-trip; the icons keep their size on screen within the rules', () => {
  for (const [pan, tilt] of [[0, 35], [90, 0], [-120, 60], [45, -30]]) {
    const pt = panTiltOf(dirOf(pan, tilt));
    near(pt.pan, pan, 1e-9);
    near(pt.tilt, tilt, 1e-9);
  }
  const I = RULES.icons;
  assert.equal(iconScale(0), I.min);
  assert.equal(iconScale(1e6), I.max);
  assert.ok(iconScale(40) > iconScale(10), 'bigger further off');
});

test('the light panel shows the model’s params; human.html skips what a studio sun has not', () => {
  const p = {};
  const gui = fakeGui();
  const changes = [];
  const P = lightParamFolders(gui, p, { onChange: (k) => changes.push(k) });
  for (const k of Object.keys(LIGHT.params)) assert.ok(k in P.controllers, k);
  P.controllers.colour.change('#00ff00');
  assert.deepEqual(changes, ['colour']);
  assert.deepEqual(lightPanelKeys(['name', 'kind', 'range', 'cone', 'when', 'from', 'to', 'season', 'height']), ['colour', 'intensity', 'castShadow', 'pan', 'tilt']);
});

test('human.html: its studio lights are lights of library/models/light.json, with the scene editor’s panel and icon, and the default look kept', () => {
  const html = read('human.html');
  assert.match(html, /studioLights\(STUDIO\)/);
  assert.match(html, /lightParamFolders\(/);
  assert.match(html, /new LightIcon\(/);
  assert.ok(!/Light lux|lightMarker/.test(html), 'the old colour and lux inputs and the marker are gone');
  assert.ok(!/new THREE\.(DirectionalLight|PointLight|SpotLight)\(/.test(html), 'still no light of its own (the stage’s)');
  // the stage's studio, read from its source (render/stage.js STUDIO)
  const src = read('src/render/stage.js');
  const spec = (name) => {
    const m = src.match(new RegExp(`${name}: \\{ color: 0x([0-9a-f]+), intensity: ([\\d.]+), dir: \\[([^\\]]+)\\] \\}`));
    return { color: parseInt(m[1], 16), intensity: +m[2], dir: m[3].split(',').map(Number) };
  };
  const STUDIO = { key: spec('key'), rim: spec('rim') };
  const [key, rim] = studioLights(STUDIO);
  for (const [L, S] of [[key, STUDIO.key], [rim, STUDIO.rim]]) {
    for (const k of Object.keys(LIGHT.params)) assert.ok(k in L.params, `${L.id}: ${k}`);
    assert.equal(L.params.kind, 'directional');
    assert.equal(L.params.colour, '#' + S.color.toString(16).padStart(6, '0'));
    assert.equal(L.params.intensity, S.intensity);
    const n = Math.hypot(...S.dir);
    const d = studioDir(L.params);
    for (let i = 0; i < 3; i++) near(d[i], S.dir[i] / n, 1e-9, `${L.id} dir ${i}`);
  }
  assert.equal(key.params.castShadow, true);
  assert.equal(rim.params.castShadow, false);
  assert.match(src, /v\.rimDir \?\? (STUDIO|LS)\.rim\.dir/, 'the rim aimed by the page'); // (WP-FACELIGHT: LS the light set's, the game's sky STUDIO's)
});

test('the assistant’s addLight still places a light, and its icon is drawn', () => {
  const scene = { world: { size: [20, 10, 20], h: 0.1 }, objects: [] };
  const r = scenePlans.addLight.call({ groundY: () => 0 }, { x: 2, z: 4, kind: 'directional', pan: 30, tilt: 40 }, { scene });
  assert.equal(scene.objects.length, 1);
  const node = scene.objects[0];
  assert.equal(node.type, 'light');
  assert.equal(r.select, node);
  // the world the voxelizer would build for it: its light where it stands
  const built = LIGHT.build(node.params).light;
  const L = { ...built, owner: 0, p: [node.x, 0.1 + built.p[1], node.z] };
  const it = iconOf(L, node);
  assert.equal(it.kind, 'directional');
  assert.equal(it.editable, true);
  assert.equal(it.cone, node.params.cone);
  const { ed } = setup({ lights: [L], objects: [node] });
  const M = new LightMarkers(ed);
  M.draw();
  assert.equal(M.icons.length, 1, 'its icon');
  assert.equal(M.icons[0].can.visible, true, 'a spotlight for directional');
});
