import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { airOf, bakeTransmittance, bakeMulti, SkyViewBaker, transmittanceAt, skyViewUV, skyViewDir, aerialExtinction, raySphere, rayleighPhase, miePhase, SKY_RULES } from '../src/render/atmosphere.js';
import { AERIAL, AERIAL_INSTALLED, aerialSkyAt, setAerial, installAerialPerspective } from '../src/render/aerialPerspective.js';
import { SkyRenderer } from '../src/render/sky.js';
import { presetOf, QUALITY_LEVELS, tiersOf } from '../src/render/quality.js';
import { skyState } from '../src/sim/sky.js';
import { World } from '../src/sim/world.js';
import { MAT } from '../src/sim/materials.js';
import { findPanes, findEaves, trimBoxes, BuildingTrim, TRIM_RULES } from '../src/render/buildingTrim.js';
import { patchesOf } from '../src/render/shaderPatch.js';

// FEAT-345 (AAA A13): Hillaire's LUT sky, the aerial perspective on every material, the buildings' trim and rooms.

const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

test('the air: ray to sphere, the phases, the transmittance (the blue lost first, the horizon the most)', () => {
  assert.equal(raySphere(6360, 1, 6460), 100);
  assert.equal(raySphere(7000, 1, 6460), -1);
  assert.ok(Math.abs(raySphere(6460, -1, 6360) - 100) < 1e-9);
  assert.ok(Math.abs(rayleighPhase(1) - 3 / (8 * Math.PI)) < 1e-12);
  assert.ok(miePhase(1, 0.8) > 50 * miePhase(-1, 0.8), 'Mie: forward');
  const A = airOf(0), T = bakeTransmittance(A);
  const up = transmittanceAt(A, T, A.Rg + 0.2, 1), side = transmittanceAt(A, T, A.Rg + 0.2, 0.02);
  assert.ok(up[0] > 0.85 && up[2] > 0.6 && up[2] < up[0], `zenith ${up}`);
  assert.ok(side[0] < up[0] && side[2] < side[0] * 0.5, `horizon ${side}`);
  assert.deepEqual(transmittanceAt(A, T, A.Rg + 0.2, -0.5), [0, 0, 0], 'the ground in the way');
  // haze: more Mie, less through
  const H = airOf(1), TH = bakeTransmittance(H);
  assert.ok(transmittanceAt(H, TH, H.Rg + 0.2, 0.1)[1] < transmittanceAt(A, T, A.Rg + 0.2, 0.1)[1]);
  // the aerial perspective's extinction: per m, blue the most, × the scale
  const e = aerialExtinction(A);
  assert.ok(e[2] > e[1] && e[1] > e[0] && e[0] > 0 && e[2] < 0.01, String(e));
});

test('the sky-view LUT: its mapping round trip; the noon sky blue overhead, paler at the horizon; the sunset red towards the sun', () => {
  const A = airOf(0), r = A.Rg + A.eye;
  for (const [cz, ca] of [[0.9, 1], [0.01, 0], [-0.3, -0.5], [0.4, 0.3]]) {
    const [u, v] = skyViewUV(A, r, cz, ca), [cz2, ca2] = skyViewDir(A, r, u, v);
    assert.ok(Math.abs(cz - cz2) < 1e-6 && Math.abs(ca - ca2) < 1e-6, `${cz},${ca} → ${cz2},${ca2}`);
  }
  assert.ok(skyViewUV(A, r, 1e-4, 1)[1] < 0.5 && skyViewUV(A, r, -0.05, 1)[1] > 0.5, 'the horizon the middle row');
  const T = bakeTransmittance(A), M = bakeMulti(A, T);
  assert.ok(M.data.every((v) => Number.isFinite(v) && v >= 0));
  const B = new SkyViewBaker(A, T, M, [48, 24], 12);
  B.begin(Math.sin((50 * Math.PI) / 180));
  assert.equal(B.step(10), false, 'a few rows at a time');
  assert.equal(B.step(100), true);
  const zen = B.at([0, 1, 0], [1, 0]), hor = B.at([0, 0.02, 1], [1, 0]);
  assert.ok(zen[2] > zen[1] && zen[1] > zen[0], `zenith blue ${zen}`);
  assert.ok(hor[0] / hor[2] > zen[0] / zen[2] && lum(hor) > lum(zen), `horizon paler, brighter ${hor}`);
  B.begin(Math.sin((1 * Math.PI) / 180));
  B.step();
  const toward = B.at([1, 0.03, 0], [1, 0]), away = B.at([-1, 0.03, 0], [1, 0]);
  assert.ok(toward[0] > toward[2] * 3 && lum(toward) > 3 * lum(away), `sunset ${toward} / ${away}`);
});

test('the aerial perspective: one named addition to three\'s fog chunks, its uniforms by reference on every program with fog', () => {
  assert.equal(AERIAL_INSTALLED, true);
  assert.equal(installAerialPerspective(), true, 'idempotent');
  const C = THREE.ShaderChunk;
  assert.ok(C.fog_pars_fragment.includes('apSkyAt') && C.fog_fragment.includes('apParams.x > 0.0'));
  assert.ok(C.fog_vertex.includes('vFogWorldDir') && C.fog_pars_vertex.includes('vFogWorldDir'));
  // (the old fog exactly when off: its factor and its mix, the tint the fog's colour)
  assert.ok(C.fog_fragment.includes('1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth )'));
  assert.ok(C.fog_fragment.includes('gl_FragColor.rgb = mix( gl_FragColor.rgb, fogTint, fogFactor )'));
  for (const k of ['standard', 'physical', 'lambert', 'phong', 'basic', 'toon', 'matcap', 'points', 'sprite']) {
    const U = THREE.ShaderLib[k].uniforms;
    assert.equal(U.apParams.value, AERIAL.apParams, k);
    // three's clone keeps a Float32Array by reference: the program reads the frame's values
    assert.equal(THREE.UniformsUtils.clone(U).apSky.value, AERIAL.apSky, k);
  }
  // (not on the probes' chunks: their addition kept apart)
  assert.ok(!C.lights_fragment_end.includes('apSkyAt'));
  // the table read back as the shader reads it
  setAerial({ strength: 1, fogShare: 0.5, sunXZ: [0, 2], ext: [1e-4, 2e-4, 4e-4], skyAt: (d, o) => ((o[0] = d[0] > 0.9 ? 1 : 0.2), (o[1] = 0.3 + d[1]), (o[2] = 0.5), o) });
  assert.deepEqual(Array.from(AERIAL.apParams), [1, 0.5, 0, 1]);
  const toward = aerialSkyAt([0, 0, 1]), away = aerialSkyAt([0, 0, -1]);
  assert.ok(Math.abs(toward[0] - 1) < 1e-6 && Math.abs(away[0] - 0.2) < 1e-6, `${toward} ${away}`);
  assert.ok(aerialSkyAt([0, 1, 0])[1] > aerialSkyAt([0, 0, 1])[1]);
  setAerial({ strength: 0 });
  assert.equal(AERIAL.apParams[0], 0);
});

test('the tiers: the LUTs on low and up, the aerial perspective on medium and up, the rooms on high and up; lowest today\'s', () => {
  const S = tiersOf('skyLut'), B = tiersOf('buildingTrim');
  assert.deepEqual(Object.keys(S), QUALITY_LEVELS);
  for (const L of ['ultra', 'high', 'medium']) assert.ok(S[L].aerial > 0 && S[L].lut, L);
  for (const L of ['low', 'lowest']) assert.equal(S[L].aerial, 0, L);
  assert.equal(S.lowest.lut, 0);
  assert.ok(S.ultra.lut[0] >= S.high.lut[0] && S.high.lut[0] >= S.medium.lut[0] && S.medium.lut[0] >= S.low.lut[0]);
  for (const L of ['ultra', 'high']) assert.equal(B[L].interior, 1, L);
  for (const L of ['medium', 'low', 'lowest']) assert.equal(B[L].interior, 0, L);
  assert.equal(B.lowest.trim, 0);
  assert.equal(presetOf(4).skyLut.lut, 0);
  // (the quality's haze stands in where there is no aerial perspective: render/view.js hazeOf)
  const view = fs.readFileSync(new URL('../src/render/view.js', import.meta.url), 'utf8');
  assert.ok(/hazeOf\(P, weather = this\.weatherNow\)/.test(view) && view.includes('this.skyR.aerial('));
});

test('the sky renderer: the LUT baked for the sun (not each frame), drawn by day with the keyed sky\'s brightness; the aerial table from it', () => {
  const R = new SkyRenderer(new THREE.Scene());
  R.group.visible = true;
  R.configure(presetOf(2));
  const cam = new THREE.PerspectiveCamera();
  const noon = skyState({ time: 12, sky: true, lat: 52, day: 172 });
  R.set(noon, 0, new THREE.Color(), { airHaze: 0 });
  assert.ok(R.front, 'whole at once the first time');
  const K = R.uniforms.uSkyLutK.value;
  assert.ok(K.x > 0.99 && K.y > 0 && K.y <= SKY_RULES.dome.gainMax);
  const tex = R.uniforms.uSkyLut.value;
  assert.deepEqual([tex.image.width, tex.image.height], presetOf(2).skyLut.lut);
  // the same sun again: nothing baked
  R.set(noon, 0, new THREE.Color(), { airHaze: 0 });
  assert.ok(R.baker.done);
  // the sun moved: baked over frames, the old one drawn meanwhile
  const later = skyState({ time: 19.5, sky: true, lat: 52, day: 172 });
  R.set(later, 0, new THREE.Color(), { airHaze: 0 });
  assert.ok(!R.baker.done && R.uniforms.uSkyLut.value === tex);
  let n = 0;
  while (!R.baker.done && n < 100) (R.update(cam, 0, 0.016), n++);
  assert.ok(n > 1 && R.uniforms.uSkyLut.value !== tex, `frames ${n}`);
  // the aerial perspective's table: the dome's colours; redder towards the low sun than away from it
  R.aerial(true, 0);
  assert.equal(AERIAL.apParams[0], 1);
  const sd = R.sunDir, t = aerialSkyAt([sd.x, 0.01, sd.z]), a = aerialSkyAt([-sd.x, 0.01, -sd.z]);
  assert.ok(t[0] / t[2] > a[0] / a[2], `${t} / ${a}`);
  const d = R.domeAt([sd.x, 0.01, sd.z]);
  assert.ok(Math.abs(d[0] - t[0]) < 0.05 * Math.max(0.05, d[0]), `${d} vs ${t}`);
  // under cloud the keyed sky; under the sea, or the aerial perspective off: the old fog
  R.set(later, 1, new THREE.Color(), { airHaze: 0 });
  assert.equal(R.uniforms.uSkyLutK.value.x, 0);
  R.aerial(false, 0);
  assert.equal(AERIAL.apParams[0], 0);
  // lowest: no LUT, no aerial perspective
  const L = new SkyRenderer(new THREE.Scene());
  L.group.visible = true;
  L.configure(presetOf(4));
  L.set(noon, 0, new THREE.Color(), {});
  L.aerial(true, 0);
  assert.equal(L.front, null);
  assert.equal(L.uniforms.uSkyLutK.value.x, 0);
  assert.equal(AERIAL.apParams[0], 0);
});

// a small house's wall: brick across z = 20 (its outside +z), a window of glass in it, a roof over the inside
function wallWorld() {
  const w = new World({ size: [5, 4, 5], h: 0.125 });
  const set = (x, y, z, m) => w.setVoxel(w.idx(x, y, z), MAT[m]);
  for (let x = 4; x < 36; x++) for (let y = 0; y < 24; y++) for (const z of [19, 20]) set(x, y, z, x >= 14 && x < 22 && y >= 8 && y < 17 ? (z === 20 ? 'glass' : 'brick') : 'brick');
  // (the glass one voxel thick: the inner layer of the opening air)
  for (let x = 14; x < 22; x++) for (let y = 8; y < 17; y++) w.mat[w.idx(x, y, 19)] = 0;
  // the roof over the inside (z < 19) and its tiles' edge overhanging the wall on the outside
  for (let x = 4; x < 36; x++) for (let z = 4; z < 23; z++) set(x, 24, z, z >= 21 ? 'tiles' : 'concrete');
  w.rebuildLists();
  return w;
}

test('the buildings\' windows and eaves read from the voxels; the trim on the wall\'s face', () => {
  const w = wallWorld();
  const P = findPanes(w);
  assert.equal(P.length, 1);
  const p = P[0];
  assert.equal(p.axis, 'z');
  assert.equal(p.s, 1, 'the outside: open to the sky');
  assert.equal(p.wall, 'brick');
  assert.deepEqual([p.u0, p.u1, p.v0, p.v1], [14 * 0.125, 22 * 0.125, 8 * 0.125, 17 * 0.125]);
  assert.equal(p.face, 21 * 0.125);
  assert.equal(p.inner, 20 * 0.125);
  const B = trimBoxes(P);
  const kinds = B.map((b) => b.kind).sort();
  assert.deepEqual(kinds, ['frame', 'frame', 'frame', 'lintel', 'sill']);
  const sill = B.find((b) => b.kind === 'sill');
  assert.ok(sill.c[2] + sill.s[2] / 2 > p.face + 0.05 && sill.c[1] < p.v0, 'the sill: under, out past the face');
  // the eaves: the tiles' edge over air, open out and down
  const E = findEaves(w);
  // (the edge along the wall facing out, and the verges at the ends of the overhang; none over the wall or the inside)
  assert.equal(E.filter((e) => e.dz === 1).length, 32);
  assert.ok(E.every((e) => e.z >= 21 && (e.dz === 1 ? e.z === 22 : e.x === 4 || e.x === 35)), JSON.stringify(E.slice(0, 3)));
  // a greenhouse's glass (no wall, open both sides), a skylight: none
  const g = new World({ size: [3, 3, 3], h: 0.125 });
  for (let x = 2; x < 10; x++) for (let y = 2; y < 10; y++) g.setVoxel(g.idx(x, y, 10), MAT.glass);
  g.rebuildLists();
  assert.equal(findPanes(g).length, 0);
});

test('the trim drawn: two instanced draws of the library\'s stone and paint, the rooms one quad a window in its named patch (high and up)', () => {
  const T = new BuildingTrim(new THREE.Group());
  T.configure(presetOf(1));
  T.setWorld(wallWorld());
  T.update(0, 0);
  const names = T.meshes.map((m) => m.name).sort();
  // (and the seams where the trim meets the wall, FEAT-366: the edge decals' tier)
  assert.deepEqual(names, ['trim:paint', 'trim:rooms', 'trim:seams', 'trim:stone']);
  const rooms = T.meshes.find((m) => m.name === 'trim:rooms');
  assert.equal(rooms.count, 1);
  assert.ok(patchesOf(rooms.material).includes('trim:interior'));
  assert.equal(rooms.material.userData.matSrc.kind, 'plaster', 'the library\'s plaster');
  assert.ok(rooms.geometry.getAttribute('aRoom'));
  // the room's quad faces out (+z), just outside the glass (the voxels' glass is opaque: the quad is the glass and the room, WP-TRIM2), as wide and high as the window, depth its z scale
  const m = new THREE.Matrix4(), pos = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  rooms.getMatrixAt(0, m);
  m.decompose(pos, q, s);
  assert.ok(Math.abs(s.x - 1) < 1e-6 && Math.abs(s.y - 1.125) < 1e-6 && s.z >= TRIM_RULES.interior.depth[0]);
  assert.ok(new THREE.Vector3(0, 0, 1).applyQuaternion(q).z > 0.999);
  assert.ok(pos.z > 21 * 0.125 && pos.z < 21 * 0.125 + 0.05, String(pos.z));
  // medium: no rooms; lowest: nothing
  T.configure(presetOf(2));
  T.update(10, 0);
  assert.ok(!T.meshes.some((x) => x.name === 'trim:rooms') && T.meshes.length === 3);
  T.configure(presetOf(4));
  T.update(20, 0);
  assert.equal(T.meshes.length, 0);
  // (no hand-made lit material: test/materials.test.js keeps the count)
  assert.ok(!/new THREE\.Mesh(Standard|Physical)Material\(/.test(fs.readFileSync(new URL('../src/render/buildingTrim.js', import.meta.url), 'utf8')));
});
