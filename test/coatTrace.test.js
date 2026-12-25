// FEAT-197: the animals' coats keep what touched them: their fur's and feathers' own trace maps (sim/surfaceTrace.js
// pointLayout, sim/coatTrace.js; render/coatTraceFx.js on the dogs', animals' and birds' figures; render/furGroom.js
// reads the map by vertex; render/feathers.js each card's wet), by the same rules as a man's (sim/traceMap.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { pointLayout } from '../src/sim/surfaceTrace.js';
import { coatMap, startCoat, feedCoat, foldCoat } from '../src/sim/coatTrace.js';
import { createCreatureWeather } from '../src/sim/bodyWeather.js';
import { buildDog } from '../src/render/dogs.js';
import { mergeCreature, AnimalRenderer, buildAnimal } from '../src/render/animals.js';
import { attachCoat, detachCoat, stepCoat, coatAt, CoatTraceFx } from '../src/render/coatTraceFx.js';
import { updateCreatureFur, CT_BLANK } from '../src/render/furGroom.js';
import { ApeRenderer, coatMaterial } from '../src/render/apes.js';
import { MonkeyRenderer } from '../src/render/monkeys.js';

/** Points over a sphere (r) at y0, their normals. */
function sphere(n = 3000, r = 0.4, y0 = 1) {
  const pts = new Float32Array(n * 3), nrm = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n, s = Math.sqrt(1 - y * y), a = i * 2.39996;
    const d = [Math.cos(a) * s, y, Math.sin(a) * s];
    pts.set([d[0] * r, y0 + d[1] * r, d[2] * r], i * 3);
    nrm.set(d, i * 3);
  }
  return { pts, nrm };
}

test('a layout from points: cells as many as the map holds, each point its texel, neighbours round it, drips off the bottom', () => {
  const { pts, nrm } = sphere();
  const L = pointLayout(24, pts, nrm);
  assert.ok(L.free && L.list.length <= 24 * 24 && L.list.length > 24 * 24 * 0.3, `${L.list.length} texels`);
  assert.ok(L.cellOf.every((t) => t >= 0 && L.mask[t]), 'every point a texel');
  // its normal outward; a texel with neighbours
  const t = L.cellOf[100];
  const p = [L.P[t * 3], L.P[t * 3 + 1] - 1, L.P[t * 3 + 2]];
  assert.ok(p[0] * L.n0[t * 3] + p[1] * L.n0[t * 3 + 1] + p[2] * L.n0[t * 3 + 2] > 0, 'outward');
  assert.ok(L.list.filter((t) => L.grid[t * 4] >= 0).length > L.list.length * 0.95);
  // the bottom: nothing lower, facing down: a drip; the top: nothing lower round it? its runs go down
  const bottom = L.cellOf[pts.length / 3 - 1];
  assert.equal(L.link[bottom], -1, 'drips off the bottom');
  const top = L.cellOf[0];
  assert.ok(L.link[top] >= 0 && L.H[L.link[top]] < L.H[top], 'runs down from the top');
});

test('a coat\'s map: wet where it was hit, running down, drying; wading to the water line; mud at its feet; shaken off; folded back', () => {
  const { pts, nrm } = sphere(4000, 0.4, 0.6);
  const map = coatMap(32, pts, nrm, 7);
  // a splash from its right side: its right flank wet, its left dry
  map.throwFluid({ fluid: 'water', amount: 0.8, spread: 0.2, from: [1.5, 0.65, 0], at: [0, 0.6, 0] });
  const side = (sgn) => {
    let w = 0, n = 0;
    for (const t of map.L.list) if (Math.sign(map.L.P[t * 3]) === sgn && Math.abs(map.L.P[t * 3]) > 0.2) (w += map.W[t] + map.F[t]), n++;
    return w / n;
  };
  assert.ok(side(1) > 0.02 && side(-1) < side(1) * 0.05, `right ${side(1).toFixed(3)}, left ${side(-1).toFixed(3)}`);
  for (let i = 0; i < 20; i++) map.step(0.1);
  const wet0 = map.summary().wet;
  assert.ok(wet0 > 0.01);
  // drying in warm dry air (hair's rate: minutes), faster with the air's drying
  map.env.dry = 6;
  for (let i = 0; i < 600; i++) map.step(1);
  assert.ok(map.summary().wet < wet0 * 0.6, `drying ${wet0.toFixed(3)} → ${map.summary().wet.toFixed(3)}`);
  // wading: wet below the water line, not above
  map.clear();
  const st = createCreatureWeather(0);
  st.inWater = 0.3;
  feedCoat(map, { T: 15, RH: 0.6 }, st, 0.1, { height: 1, ground: 0.2 });
  let below = 0, above = 0, nb = 0, na = 0;
  for (const t of map.L.list) map.L.H[t] < 0.45 ? ((below += map.W[t]), nb++) : map.L.H[t] > 0.6 ? ((above += map.W[t]), na++) : 0;
  assert.ok(below / nb > 0.9 && above / na < 0.01, `below ${(below / nb).toFixed(2)}, above ${(above / na).toFixed(2)}`);
  // mud picked up on the ground (its one value's gain): on its lowest part
  map.clear();
  st.inWater = 0;
  st.mud = 0.3;
  feedCoat(map, null, st, 0.1, { rnd: () => 0.5 });
  const mudLow = map.low.reduce((s, t) => s + map.M[t], 0);
  assert.ok(mudLow > 0, 'mud on its legs');
  assert.ok(map.L.list.every((t) => map.M[t] === 0 || map.L.P[t * 3 + 1] < 0.6), 'none on its back');
  // started from its one value: wet all over, snow on its back only
  map.clear();
  startCoat(map, { wet: 0.5, snow: 0.6, mud: 0 });
  const backT = map.L.list.find((t) => map.L.Ny[t] > 0.9), bellyT = map.L.list.find((t) => map.L.Ny[t] < -0.9);
  assert.ok(map.Sn[backT] > 0.3 && map.Sn[bellyT] === 0 && map.W[bellyT] > 0.3);
  // a shake: the snow and the water off it
  const sn0 = map.Sn[backT], w0 = map.W[bellyT];
  st.mud = 0; // (no new mud meanwhile)
  st.shake = 0.6;
  feedCoat(map, null, st, 0.3, {});
  assert.ok(map.Sn[backT] < sn0 * 0.8 && map.W[bellyT] < w0, 'shaken off');
  // freed: what it leaves on its one value
  const f = foldCoat(map);
  assert.ok(f.wet > 0.1 && f.snow > 0.05, JSON.stringify(f));
});

test('a dog\'s coat: its fur\'s vertices their texels, its material reading the map, its flank wet where splashed; freed by the LOD', () => {
  const F = buildDog('shepherd');
  F.root.position.set(0, 0, 0);
  mergeCreature(F);
  assert.ok(F.shells.length, 'merged fur');
  const g = F.shells[0].geometry;
  assert.ok(g.attributes.aCtUv, 'its texel attribute');
  // the fur's program: the map read by vertex, its stains, mud and snow in its colour
  const U = F.shells[0].material.userData.furU;
  assert.equal(U.uCtOn.value.x, 0, 'no map yet');
  const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>\n#include <project_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>\n#include <lights_fragment_end>' };
  F.shells[0].material.onBeforeCompile(sh);
  assert.match(sh.vertexShader, /vCtA = texture2D\(uCt, ctQ \* 0\.5\)/);
  assert.match(sh.vertexShader, /float gWet = clamp\(max\(uFurWx\.x, vCtA\.x\)/);
  assert.match(sh.fragmentShader, /furSnowL = vCtB\.w/);
  assert.ok(sh.uniforms.uCt.value === CT_BLANK);
  // its map
  const st = createCreatureWeather(0);
  st.wet = 0.2;
  const T = attachCoat(F, { N: 32, st });
  assert.ok(T && U.uCtOn.value.x === 1 && U.uCt.value === T.tex, 'bound');
  const A = g.attributes.aCtUv.array;
  assert.ok(A.some((x) => x > 0) && A.every((x) => x >= 0 && x < 32));
  // its one value not drawn while it has a map (the map is)
  updateCreatureFur(F, 0, { wet: 0.9, snow: 0.5 });
  assert.equal(U.uFurWx.value.x, 0);
  // a bucket at its left flank: wet there, not on its right
  F.root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(F.root);
  const mid = box.getCenter(new THREE.Vector3());
  T.map.clear();
  T.map.throwFluid({ fluid: 'mud', amount: 1, spread: 0.15, from: [mid.x + 2, mid.y + 0.1, mid.z], at: [mid.x, mid.y + 0.1, mid.z] });
  stepCoat(F, 0.2);
  assert.ok(T.uploads >= 1 && T.data.some((x) => x > 0), 'uploaded');
  const hit = coatAt(F, [box.max.x, mid.y + 0.1, mid.z]), far = coatAt(F, [box.min.x, mid.y + 0.1, mid.z]);
  assert.ok(hit.mud > 0.1 && far.mud < 0.01, `its flank ${hit.mud.toFixed(2)}, the other ${far.mud.toFixed(2)}`);
  detachCoat(F);
  assert.equal(U.uCtOn.value.x, 0, 'its one value again');

  // by the LOD: near a map, far freed into its one value
  const fx = new CoatTraceFx();
  const a = { p: [0, 0, 0], splats: [{ fluid: 'water', amount: 1, from: [mid.x + 2, mid.y, mid.z], at: [mid.x, mid.y, mid.z] }] };
  const q = { N: 64, near: 5, max: 3, mid: 20 };
  const st2 = createCreatureWeather(0);
  for (let i = 0; i < 5; i++) fx.update(0.1, [{ a, F, st: st2, d: 2, env: { T: 15, RH: 0.6 }, height: 0.55 }], { quality: q });
  assert.equal(fx.stats.maps, 1);
  assert.ok(F.coatTrace && F.coatTrace.map.summary().wet > 0.005, 'splashed');
  fx.update(0.1, [{ a, F, st: st2, d: 40, env: null, height: 0.55 }], { quality: q });
  assert.equal(fx.stats.maps, 0);
  assert.ok(!F.coatTrace && st2.wet > 0.005, `freed into its one value ${st2.wet.toFixed(3)}`);
});

test('a horse\'s hide (a kind\'s shared material): its own copy while it has a map, its kind\'s texels, wet where splashed', () => {
  const F = buildAnimal('horse');
  assert.ok(F?.beast, 'a hoofed beast (its hide and plain parts already one mesh each)');
  const shared = F.T.hideMat;
  const mesh = F.merged.find((m) => m.material === shared);
  const T = attachCoat(F, { N: 32 });
  assert.ok(T && mesh.material !== shared, 'its own copy of the hide');
  assert.ok(F.T.lods.every((g) => g.attributes.aCtUv), 'its kind\'s texels on every level');
  // its program reads its own map; the shared one none
  const fake = () => ({ uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>\n#include <emissivemap_fragment>' });
  const own = fake(), sh = fake();
  mesh.material.onBeforeCompile(own);
  shared.onBeforeCompile(sh);
  assert.ok(own.uniforms.uCt.value === T.tex && own.uniforms.uCtOn.value.x === 1);
  assert.equal(sh.uniforms.uCtOn.value.x, 0);
  assert.match(own.fragmentShader, /clamp\(uCoatWx\.x, 0\.0, 1\.0\) \* \(1\.0 - uCtOn\.x\)/, 'its one value off while it has a map');
  assert.match(own.vertexShader, /vCtA = texture2D\(uCt/);
  // a bucket of mud at its right flank
  F.root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(F.root);
  const mid = box.getCenter(new THREE.Vector3());
  T.map.throwFluid({ fluid: 'mud', amount: 1, spread: 0.2, from: [mid.x + 3, mid.y, mid.z], at: [mid.x, mid.y, mid.z] });
  stepCoat(F, 0.2);
  const hit = coatAt(F, [box.max.x, mid.y, mid.z]), far = coatAt(F, [box.min.x, mid.y, mid.z]);
  assert.ok(hit.mud > 0.1 && far.mud < 0.01, `its flank ${hit.mud.toFixed(2)}, the other ${far.mud.toFixed(2)}`);
  detachCoat(F);
  assert.equal(mesh.material, shared, 'the kind\'s material again');
});

test('a bird\'s coat: its feathers each their own wet, from the map where the splash hit', () => {
  const parent = new THREE.Group();
  const R = new AnimalRenderer(parent);
  R.setTier('high');
  const animals = [{ species: 'crow', p: [0, 0, 2], yaw: 0, anim: 'stand', speed: 0, size: 1, seed: 0.1 }];
  const world = { animals, time: 0, ambient: 15 };
  const sim = { world, weather: { windSpeed: 0, windDir: 0, ambient: 15 } };
  const eye = new THREE.Vector3(0, 0.5, 0);
  for (let f = 0; f < 3; f++) R.update(world, f / 30, 1 / 30, eye, sim);
  const F = R.figs.get(animals[0]);
  const T = attachCoat(F, { N: 32 });
  assert.ok(T, 'a bird\'s coat map (its posed points)');
  F.root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(F.root);
  const mid = box.getCenter(new THREE.Vector3());
  T.map.splatAt(new THREE.Vector3(box.max.x, mid.y, mid.z).applyMatrix4(F.root.matrixWorld.clone().invert()).toArray(), { fluid: 'water', amount: 2, radius: 0.08 });
  R.update(world, 0.2, 1 / 30, eye, sim);
  const S = R.feathers.mesh.geometry.attributes.aState.array, n = R.featherStats.cards;
  let wetN = 0, dryN = 0;
  for (let i = 0; i < n; i++) S[i * 4] > 0.2 ? wetN++ : dryN++;
  assert.ok(wetN > 0 && dryN > wetN, `cards wet ${wetN}, dry ${dryN}`);
  detachCoat(F);
});

test('an ape\'s and a monkey\'s coat (shared by their kind): its own copy while it has a map, its skin\'s and hair\'s texels, mud where it hit (FEAT-243)', () => {
  const R = new ApeRenderer(new THREE.Group());
  const apes = [{ species: 'gorilla', role: 'silverback', size: 1, p: [0, 0, 0], yaw: 0, anim: 'stand', phase: 0, seed: 0.1 }];
  const w = { apes };
  for (let i = 0; i < 3; i++) R.update(w, i / 60, 1 / 60, new THREE.Vector3(0, 1.3, 2));
  const F = R.figs.get(apes[0]);
  assert.ok(F?.ape && F.mesh && F.fur, 'its skin and its hair');
  const shared = F.mesh.material;
  const T = attachCoat(F, { N: 32 });
  assert.ok(T && F.mesh.material !== shared && F.fur.material === F.mesh.material, 'its own copy of the coat, skin and hair');
  assert.ok(F.mesh.geometry.attributes.aCtUv && F.fur.geometry.attributes.aCtUv, 'its skin\'s and hair\'s texels');
  const fake = () => ({ uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>\n#include <emissivemap_fragment>' });
  const own = fake(), sh = fake();
  F.mesh.material.onBeforeCompile(own);
  shared.onBeforeCompile(sh);
  assert.ok(own.uniforms.uCt.value === T.tex && own.uniforms.uCtOn.value.x === 1);
  assert.equal(sh.uniforms.uCtOn.value.x, 0, 'the kind\'s none');
  assert.match(own.fragmentShader, /\(1\.0 - uCtOn\.x\)/, 'its one value off while it has a map');
  assert.match(own.vertexShader, /vCtA = texture2D\(uCt/);
  // a bucket of mud at its right flank, as posed (its arm hanging there: the throw through its bone into the rest skin)
  F.root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(F.mesh);
  const mid = box.getCenter(new THREE.Vector3());
  const fx0 = new CoatTraceFx();
  for (const t of fx0.splatsOf(F, { splats: [{ fluid: 'mud', amount: 1, spread: 0.2, from: [mid.x + 3, mid.y, mid.z], at: [mid.x, mid.y, mid.z] }] })) T.map.throwFluid(t);
  stepCoat(F, 0.2);
  const hit = coatAt(F, [box.max.x, mid.y, mid.z]), far = coatAt(F, [box.min.x, mid.y, mid.z]);
  assert.ok(hit.mud > 0.1 && far.mud < 0.01, `its flank ${hit.mud.toFixed(2)}, the other ${far.mud.toFixed(2)}`);
  // drawn again with its own coat (dressFur keeps it), freed: the kind's again
  R.update(w, 0.1, 1 / 60, new THREE.Vector3(0, 1.3, 2));
  assert.equal(F.fur.material, F.coatMat);
  detachCoat(F);
  assert.ok(F.mesh.material === shared && F.fur.material === shared, 'the kind\'s coat again');
  // the fx through the body weather's list: a near monkey gets one
  const M = new MonkeyRenderer(new THREE.Group());
  const monkeys = [{ species: 'macaque', p: [0, 0, 0], yaw: 0, anim: 'sit', phase: 0, seed: 0.2, size: 1 }];
  for (let i = 0; i < 3; i++) M.update({ monkeys }, i / 60, 1 / 60, new THREE.Vector3(0, 0.5, 1));
  const G = [...M.figs.values()][0];
  assert.ok(G?.mesh, 'a monkey drawn');
  const fx = new CoatTraceFx();
  const st = createCreatureWeather(0.3);
  fx.update(0.1, [{ a: monkeys[0], F: G, st, d: 1, env: null, height: 0.35 }], { quality: { N: 64, near: 8, max: 4, mid: 20 } });
  assert.equal(fx.stats.maps, 1);
  assert.ok(G.coatMat && G.mesh.material === G.coatMat);
  fx.clear();
  assert.ok(!G.coatMat && G.mesh.material === coatMaterial(G.mesh.material.userData.U.uDensity.value));
});
