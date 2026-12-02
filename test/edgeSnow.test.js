import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createSimulation } from '../src/sim/createSimulation.js';
import { edgeGround, edgeMaterial, EDGE_SNOW } from '../src/render/edgeGround.js';
import { SNOW_COVER } from '../src/render/archipelago.js';
import { SCENARIOS } from '../src/scenarios.js';

/**
 * The land round a snowy scene carries its snow (render/edgeGround.js): the winter yard's edge was a
 * dark brown band of earth round the white yard.
 */
test('the land round a snowy yard: snow on it, its plane level with the snow', () => {
  const sc = SCENARIOS.winterMorning;
  const sim = createSimulation({ world: sc.world, weather: sc.weather, noFire: true, objects: [] });
  const e = edgeGround(sim.world);
  assert.ok(e, 'a ground round it');
  assert.ok(Math.abs(e.snow - sc.weather.snowCover) < 0.03, `the snow along its edge ${e.snow.toFixed(3)} m (lying ${sc.weather.snowCover} m)`);
  // a summer yard: none
  const s2 = createSimulation({ world: sc.world, weather: { ...sc.weather, ambient: 18, snowCover: 0, season: 'summer' }, noFire: true, objects: [] });
  assert.equal(edgeGround(s2.world).snow, 0);
});

test('the snow over it: white where the cover is whole, the ground where there is none, in the hollows first', () => {
  assert.equal(EDGE_SNOW.amount(0, 0.5), 0, 'no cover: the ground');
  assert.ok(EDGE_SNOW.amount(1, 0.5) > 0.99, 'whole cover: snow');
  assert.ok(EDGE_SNOW.amount(0.25, 0.1) < EDGE_SNOW.amount(0.25, 0.9) || EDGE_SNOW.amount(0.25, 0.9) === 1, 'thin: on the rises less (hollows first: the ground\'s height low there)');
  const lum = 0.2126 * EDGE_SNOW.color[0] + 0.7152 * EDGE_SNOW.color[1] + 0.0722 * EDGE_SNOW.color[2];
  assert.ok(lum > 0.8 && lum < 0.97 && EDGE_SNOW.color[2] >= EDGE_SNOW.color[0], 'snow: bright, a little blue');
  // the material follows the scene's snow cover as it is now (it melts out there as in the scene)
  const m = edgeMaterial('soil');
  assert.equal(m.userData.pbrUniforms.uEdgeSnow, SNOW_COVER.uSnowCover);
  const sh = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} };
  m.onBeforeCompile(sh, null);
  const f = sh.fragmentShader;
  const at = f.indexOf('float eSnow'), lights = f.indexOf('#include <lights_physical_fragment>');
  assert.ok(at > 0 && at < lights, 'laid over the ground before its light');
  assert.ok(f.indexOf('PbrS pbr') < at && f.indexOf('#include <normal_fragment_maps>') < at && f.indexOf('#include <metalnessmap_fragment>') < at, 'after what it uses is declared');
  assert.ok(sh.uniforms.uEdgeSnow, 'its uniform');
});

test("the yard's snow reaches over the box's edge (a strip of bare ground was left round it: a dark border; then a thin dark line at the edge)", async () => {
  const { SnowRenderer, SNOW_LIP } = await import('../src/render/snow.js');
  const sc = SCENARIOS.winterMorning;
  const sim = createSimulation({ world: sc.world, weather: sc.weather, noFire: true, objects: [] });
  const w = sim.world;
  const S = w.snow;
  assert.ok(S?.cover, 'a snow field');
  const R = new SnowRenderer(new THREE.Group());
  R.build(S, w);
  const p = R.mesh.geometry.attributes.position.array;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let k = 0; k < p.length; k += 3) (minX = Math.min(minX, p[k])), (maxX = Math.max(maxX, p[k])), (minZ = Math.min(minZ, p[k + 2])), (maxZ = Math.max(maxZ, p[k + 2]));
  assert.ok(SNOW_LIP > 0.1 && SNOW_LIP < 1, 'a lip over the land round it');
  assert.ok(Math.abs(minX + SNOW_LIP) < 1e-6 && Math.abs(minZ + SNOW_LIP) < 1e-6, `from over the edge (${minX}, ${minZ})`);
  assert.ok(Math.abs(maxX - S.sx * S.sh - SNOW_LIP) < 1e-5 && Math.abs(maxZ - S.sz * S.sh - SNOW_LIP) < 1e-5, 'to over the far edge');
  assert.ok(Math.abs(S.sx * S.sh - w.nx * w.h) < w.h, 'the box');
});
