import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installAsyncCompile, drawKind } from '../src/render/asyncCompile.js';
import { sceneStatus } from '../src/render/sceneReady.js';

// The load time (docs/plans/history/engine-plan.md ENG-6): the scene's shader programs compiled in the background, the
// meshes drawn with plain stand-ins meanwhile, and a scene's "ready" waiting for all of it.

/** A renderer that only records: what was drawn with what, what was compiled; ready(m) whether m's program is in. */
function fakeRenderer() {
  const drawn = [];
  const props = new Map();
  let t = 0;
  const R = {
    extensions: { has: () => true },
    getContext: () => ({}),
    target: null,
    getRenderTarget: () => R.target,
    setRenderTarget(t) {
      R.target = t;
    },
    properties: { get: (m) => props.get(m) ?? props.set(m, {}).get(m) },
    renderBufferDirect(cam, scene, geo, mat) {
      // (three uploads a material's uniforms when the material changes: what each draw shows)
      drawn.push({ mat, color: mat.color?.getHex() });
    },
    compiled: [],
    ready: () => false,
    compile(only, cam, scene) {
      only.traverse((o) =>
        (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
          R.compiled.push([m, R.target, o, scene]);
          R.properties.get(m).currentProgram = { isReady: () => R.ready(m) };
        }),
      );
    },
  };
  return { R, drawn, clock: { now: () => t, add: (ms) => (t += ms) } };
}

test('stand-ins: one per material, each its own colour (a shared one kept the first colour drawn), their programs in the background too', () => {
  const { R, drawn, clock } = fakeRenderer();
  const ac = installAsyncCompile(R, { now: clock.now });
  const scene = new THREE.Scene();
  const red = new THREE.MeshStandardMaterial({ color: 0xff0000 });
  const blue = new THREE.MeshStandardMaterial({ color: 0x0000ff, vertexColors: true });
  const a = new THREE.Mesh(new THREE.BoxGeometry(), red);
  const b = new THREE.InstancedMesh(new THREE.BoxGeometry(), blue, 4);
  const frame = () => {
    drawn.length = 0;
    R.renderBufferDirect(null, scene, a.geometry, red, a, null);
    R.renderBufferDirect(null, scene, b.geometry, blue, b, null);
    ac.flush();
  };
  frame();
  assert.equal(drawn.length, 0, 'the first frame: nothing (not even the stand-in: its program compiling)');
  assert.equal(R.compiled.length, 4, 'the two materials and their two stand-ins queued');
  const standIns = R.compiled.filter(([m]) => m.isMeshBasicMaterial);
  assert.equal(standIns.length, 2);
  // (the stand-in compiled for the object as it is: instanced here, as the object is)
  const bStand = standIns.find(([, , o]) => o.isInstancedMesh);
  assert.ok(bStand, 'compiled for an instanced object');
  assert.equal(bStand[2].geometry, b.geometry);
  assert.equal(b.material, blue, 'the object itself untouched');
  R.ready = (m) => m.isMeshBasicMaterial;
  frame();
  frame();
  assert.equal(drawn.length, 2, 'the stand-ins drawn once theirs are in');
  assert.ok(drawn.every((d) => d.mat.isMeshBasicMaterial));
  assert.notEqual(drawn[0].mat, drawn[1].mat, 'a stand-in each (three refreshes the uniforms per material)');
  const dim = (hex) => new THREE.Color(hex).multiplyScalar(0.6).getHex();
  assert.deepEqual(
    drawn.map((d) => d.color),
    [dim(0xff0000), dim(0x0000ff)],
  );
  assert.equal(drawn[1].mat.vertexColors, true, 'vertex colours kept: the voxel surface is coloured by them');
  // then the materials themselves
  R.ready = () => true;
  frame();
  frame();
  assert.deepEqual(
    drawn.map((d) => d.mat),
    [red, blue],
  );
  assert.equal(ac.stats.pending, 0);
  // a library material (white, its colour in the texture): grey, not white
  const lib = new THREE.MeshStandardMaterial({ color: 0xffffff });
  lib.userData.pbr = 'stone';
  R.ready = (m) => m.isMeshBasicMaterial;
  for (let k = 0; k < 3; k++) {
    drawn.length = 0;
    R.renderBufferDirect(null, scene, a.geometry, lib, a, null);
    ac.flush();
  }
  assert.ok(drawn[0]?.mat.isMeshBasicMaterial && drawn[0].color < 0xc0c0c0 && drawn[0].color > 0x404040);
  // nothing in place of a transparent one (a stand-in would be opaque)
  const glass = new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.3 });
  drawn.length = 0;
  R.renderBufferDirect(null, scene, a.geometry, glass, a, null);
  assert.equal(drawn.length, 0);
});

test('idle: nothing queued or compiling, and nothing new for a while', () => {
  const { R, clock } = fakeRenderer();
  const ac = installAsyncCompile(R, { now: clock.now });
  const scene = new THREE.Scene();
  assert.equal(ac.idle(), true, 'nothing drawn yet');
  const m = new THREE.MeshStandardMaterial();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), m);
  R.renderBufferDirect(null, scene, mesh.geometry, m, mesh, null);
  assert.equal(ac.idle(), false, 'queued, not yet flushed: not idle');
  ac.flush();
  assert.equal(ac.stats.pending, 2, 'it and its stand-in');
  assert.equal(ac.idle(), false, 'compiling');
  R.ready = () => true;
  clock.add(100);
  ac.flush();
  assert.equal(ac.stats.pending, 0);
  assert.equal(ac.idle(), true);
  assert.equal(ac.idle(1000), false, 'its program came in 100 ms ago: a scene may still be bringing more');
  clock.add(1000);
  assert.equal(ac.idle(1000), true);
});

test("compiled for the target it is drawn to (the composer's) and drawn as itself there once ready", () => {
  const { R, drawn, clock } = fakeRenderer();
  const ac = installAsyncCompile(R, { now: clock.now });
  const scene = new THREE.Scene();
  const m = new THREE.MeshStandardMaterial();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), m);
  const rt = { uuid: 'rt' };
  R.setRenderTarget(rt);
  R.renderBufferDirect(null, scene, mesh.geometry, m, mesh, null);
  R.setRenderTarget(null);
  ac.flush();
  assert.deepEqual(
    R.compiled.filter(([x]) => x === m).map(([x, t]) => [x, t]),
    [[m, rt]],
  );
  assert.equal(R.getRenderTarget(), null, 'the target put back');
  R.ready = () => true;
  ac.flush();
  drawn.length = 0;
  R.setRenderTarget(rt);
  R.renderBufferDirect(null, scene, mesh.geometry, m, mesh, null);
  assert.equal(drawn[0].mat, m);
  // the same material to the screen is another program (tone mapping, sRGB): held back again
  R.setRenderTarget(null);
  R.renderBufferDirect(null, scene, mesh.geometry, m, mesh, null);
  assert.equal(drawn.length, 1);
  assert.notEqual(drawKind(mesh, rt), drawKind(mesh, null));
});

test("the shadow pass (no scene): a caster held back till its depth program is in, compiled with the scene's lights", () => {
  const { R, drawn, clock } = fakeRenderer();
  const ac = installAsyncCompile(R, { now: clock.now });
  const depth = new THREE.MeshDepthMaterial();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  const shadowMap = { uuid: 'shadow' };
  // (before any scene is drawn: as three does, there are no lights to compile it with)
  R.setRenderTarget(shadowMap);
  R.renderBufferDirect(null, null, mesh.geometry, depth, mesh, null);
  assert.equal(drawn.at(-1).mat, depth);
  drawn.length = 0;
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xffffff, 0.01);
  const sun = new THREE.DirectionalLight();
  scene.add(sun);
  R.ready = () => true;
  R.setRenderTarget(null);
  R.renderBufferDirect(null, scene, mesh.geometry, mesh.material, mesh, null);
  ac.flush();
  ac.flush();
  R.ready = () => false;
  const depth2 = new THREE.MeshDepthMaterial();
  R.setRenderTarget(shadowMap);
  R.renderBufferDirect(null, null, mesh.geometry, depth2, mesh, null);
  assert.equal(drawn.length, 0, 'not drawn: no shadow from it a frame or two, no stand-in');
  R.setRenderTarget(null);
  ac.flush();
  const c = R.compiled.find(([m]) => m === depth2);
  assert.ok(c, 'compiled');
  assert.equal(c[1], shadowMap, 'for the shadow map');
  assert.equal(c[2].material, depth2, 'as the caster with its depth material');
  // (as three draws the shadow pass: no fog in it, else a depth material that takes fog compiled
  // once with it here and once without when drawn; the lights the scene's)
  assert.ok(c[3].isScene && !c[3].fog && !c[3].environment);
  const lights = [];
  c[3].traverseVisible((o) => o.isLight && lights.push(o));
  assert.deepEqual(lights, [sun]);
  R.ready = () => true;
  ac.flush();
  R.setRenderTarget(shadowMap);
  R.renderBufferDirect(null, null, mesh.geometry, depth2, mesh, null);
  assert.equal(drawn.at(-1).mat, depth2);
});

test('without the extension it does nothing (the compile would block anyway)', () => {
  const { R } = fakeRenderer();
  R.extensions.has = () => false;
  const was = R.renderBufferDirect;
  const ac = installAsyncCompile(R);
  assert.equal(ac.stats.on, false);
  assert.equal(R.renderBufferDirect, was);
  assert.equal(ac.idle(5000), true);
});

test('sceneStatus: ready only once the figures, the world surface and every program are in', () => {
  const figures = { ready: true };
  const ac = { stats: { pending: 0 }, idle: () => true };
  const surface = { visible: true, ready: true };
  assert.equal(sceneStatus({ figures, asyncCompile: ac, surface }).ready, true);
  assert.equal(sceneStatus({ figures: { ready: false }, asyncCompile: ac, surface }).ready, false);
  assert.equal(sceneStatus({ figures, asyncCompile: ac, surface: { visible: true, ready: false } }).ready, false, 'the surface still meshing');
  assert.equal(sceneStatus({ figures, asyncCompile: ac, surface: { visible: false, ready: false } }).ready, true, 'the cubes drawn instead: no surface to wait for');
  const busy = { stats: { pending: 3 }, idle: () => false };
  const s = sceneStatus({ figures, asyncCompile: busy, surface });
  assert.equal(s.ready, false);
  assert.equal(s.compiling, 3);
  assert.equal(sceneStatus({ figures, asyncCompile: null, surface }).ready, true, 'no background compile: programs compiled when drawn');
  assert.equal(sceneStatus({ figures, asyncCompile: ac, surface, baking: true }).ready, false, 'the library still baking');
  assert.equal(sceneStatus({ figures, asyncCompile: ac, surface, files: { ready: false } }).ready, false, 'a library file (the kraken\'s) still loading');
  assert.equal(sceneStatus({ figures, asyncCompile: ac, surface, files: { ready: true } }).files, true);
});

test('only the view\'s scene held back: a one-off render (the sky into the environment map, the material bake) drawn as it is', () => {
  const { R, drawn, clock } = fakeRenderer();
  const view = new THREE.Scene();
  installAsyncCompile(R, { now: clock.now, gate: (s) => s === view });
  const other = new THREE.Scene();
  const m = new THREE.MeshBasicMaterial({ color: 0x336699 });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), m);
  R.renderBufferDirect(null, other, mesh.geometry, m, mesh, null);
  assert.equal(drawn.at(-1)?.mat, m, 'drawn at once (held back, the environment map was made of stand-ins and kept)');
  drawn.length = 0;
  R.renderBufferDirect(null, view, mesh.geometry, m, mesh, null);
  assert.equal(drawn.length, 0, "the view's scene held back");
});

test("a material's own stand-in (the figures'): drawn as it is in its place, and its program's long compile does not hold the scene once the stand-in is in (PLAN3 GC)", () => {
  const { R, drawn, clock } = fakeRenderer();
  const ac = installAsyncCompile(R, { now: clock.now });
  const scene = new THREE.Scene();
  const own = new THREE.MeshStandardMaterial({ color: 0x336699 });
  own.userData.isStandIn = true;
  const full = new THREE.MeshPhysicalMaterial({ color: 0xffffff });
  full.userData.standIn = own;
  const a = new THREE.Mesh(new THREE.BoxGeometry(), full);
  const frame = () => {
    drawn.length = 0;
    R.renderBufferDirect(null, scene, a.geometry, full, a, null);
    ac.flush();
    clock.add(100);
  };
  frame();
  assert.ok(R.compiled.some(([m]) => m === own), 'its own stand-in compiled, not a plain one');
  assert.ok(!R.compiled.some(([m]) => m.isMeshBasicMaterial), 'no plain stand-in made');
  assert.equal(R.compiled.findIndex(([m]) => m === own) < R.compiled.findIndex(([m]) => m === full), true, 'the stand-in started first');
  assert.equal(ac.idle(0), false, 'nothing drawn yet: not idle');
  R.ready = (m) => m === own;
  frame();
  frame();
  assert.equal(drawn.length, 1);
  assert.equal(drawn[0].mat, own, 'drawn as its stand-in, its colour untouched');
  assert.equal(drawn[0].color, 0x336699);
  clock.add(2000);
  assert.equal(ac.idle(1500), true, 'its own program still compiling, its stand-in in: idle');
  R.ready = () => true;
  frame();
  frame();
  assert.equal(drawn[0].mat, full, 'then as itself');
});

test('a new material whose program three already has is not something new: idle at once, no settle held (PLAN3 HJ)', () => {
  const { R, clock } = fakeRenderer();
  const ac = installAsyncCompile(R, { now: clock.now });
  const scene = new THREE.Scene();
  const m1 = new THREE.MeshBasicMaterial({ color: 0x808080, transparent: true });
  const a = new THREE.Mesh(new THREE.BoxGeometry(), m1);
  // a real compile: not ready at its first look, then ready: the settle counts from its start
  R.renderBufferDirect(null, scene, a.geometry, m1, a, null);
  ac.flush();
  clock.add(100);
  ac.flush();
  assert.ok(!ac.idle(0), 'compiling');
  R.ready = () => true;
  clock.add(400);
  ac.flush();
  assert.ok(!ac.idle(1500), 'within the settle of a real compile');
  clock.add(2000);
  assert.ok(ac.idle(1500));
  // a second material of the same program (ready at its first look): idle with no settle
  const m2 = m1.clone();
  R.renderBufferDirect(null, scene, a.geometry, m2, a, null);
  ac.flush();
  assert.ok(ac.idle(1500), 'its program in already: idle, the settle not started again');
  ac.flush();
  assert.ok(ac.idle(1500));
});

test('warm: what is shown but out of view queued as drawn last, into the same target; hidden things left alone (PLAN3 HJ)', () => {
  const { R } = fakeRenderer();
  const ac = installAsyncCompile(R, { now: () => 0 });
  const scene = new THREE.Scene();
  const target = { uuid: 'rt' };
  const seen = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  const away = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  const hidden = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  hidden.visible = false;
  scene.add(seen, away, hidden);
  assert.equal(ac.warm(scene), 0, 'nothing drawn yet: no camera, no target to warm into');
  R.target = target;
  R.renderBufferDirect(new THREE.PerspectiveCamera(), scene, seen.geometry, seen.material, seen, null);
  R.target = null;
  assert.equal(ac.warm(scene), 1, 'the one out of view; the drawn one queued already, the hidden one not');
  R.compiled.length = 0;
  ac.flush();
  const got = R.compiled.filter(([m]) => m === away.material);
  assert.equal(got.length, 1);
  assert.equal(got[0][1], target, 'into the target the scene was drawn into');
  assert.ok(!R.compiled.some(([m]) => m === hidden.material));
});

test('warm: stops walking once all it has seen is compiled; walks again when something new is drawn (PLAN3 HJ)', () => {
  const { R } = fakeRenderer();
  R.ready = () => true;
  const ac = installAsyncCompile(R, { now: () => 0 });
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera();
  const a = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  const b = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  scene.add(a, b);
  R.renderBufferDirect(cam, scene, a.geometry, a.material, a, null);
  assert.equal(ac.warm(scene), 1, 'the one out of view');
  ac.flush();
  ac.flush();
  assert.equal(ac.warm(scene), 0, 'all compiled: this walk finds nothing and settles');
  const walks = ac.stats.warmWalks;
  for (let i = 0; i < 5; i++) assert.equal(ac.warm(scene), 0);
  assert.equal(ac.stats.warmWalks, walks, 'settled: the scene not walked again');
  // something new comes in: one part drawn, another out of view
  const c = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  const d = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  scene.add(c, d);
  R.renderBufferDirect(cam, scene, c.geometry, c.material, c, null);
  assert.equal(ac.warm(scene), 1, 'a new material drawn: walked again, its unseen side found');
  assert.equal(ac.stats.warmWalks, walks + 1);
});
