import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { QUALITY_LEVELS } from '../src/render/quality.js';
import { GRASS_TIERS, SEABED_TIERS, coverLod, coverBand, midTuft, crossCard } from '../src/render/coverLod.js';
import { GroundCoverRenderer } from '../src/render/groundCover.js';
import { GRASS_KINDS } from '../src/sim/groundCover.js';
import { undersea, UnderseaDressing, BLADES } from '../src/render/underseaDressing.js';
import { seabedKinds } from '../src/render/coverFigures.js';
import { reefTerrain } from '../src/world/gen/terrain/reef.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { seed } from './seed.js';

/**
 * Levels of detail for the land's grass and the sea's plants (PLAN3 HG, FEAT-207 (f)), and the sea's
 * plants moved by the water's current and the waves' surge, a reef's bed dressed by its zones ((e)).
 */
const tris = (M) => (M.geometry.index ? M.geometry.index.count : M.geometry.attributes.position.count) / 3;

test('the tiers: near < mid < far, fewer kept further; a better GPU further and more (render/quality.js grassLod, seabed)', () => {
  for (const TS of [GRASS_TIERS, SEABED_TIERS])
    QUALITY_LEVELS.forEach((L, i) => {
      const T = TS[L];
      assert.ok(T.near < T.mid && T.mid < T.far, `${L}: ${T.near} < ${T.mid} < ${T.far}`);
      assert.ok(T.farFrac < T.midFrac && T.midFrac < 1, `${L}: fewer kept further`);
      if (i) {
        const U = TS[QUALITY_LEVELS[i - 1]];
        assert.ok(U.near > T.near && U.far > T.far && U.midFrac >= T.midFrac, `${QUALITY_LEVELS[i - 1]} beyond ${L}`);
      }
    });
  assert.ok(SEABED_TIERS.lowest.bed < SEABED_TIERS.medium.bed && SEABED_TIERS.medium.bed < SEABED_TIERS.ultra.bed);
  // (the coral heads: full near, a share simpler to a limit, by the tier)
  QUALITY_LEVELS.forEach((L, i) => {
    const T = SEABED_TIERS[L];
    assert.ok(T.coralNear < T.coralFar && T.coralFrac > 0 && T.coralFrac < 1, L);
    if (i) assert.ok(SEABED_TIERS[QUALITY_LEVELS[i - 1]].coralFar > T.coralFar);
  });
  // the bands: all near; midFrac of them in the middle; farFrac far; none past far; shrinking at the end of a reach
  const T = GRASS_TIERS.medium;
  const N = 4000;
  const count = (d) => Array.from({ length: N }, (_, k) => coverLod(d, (k + 0.5) / N, T)).filter(Boolean);
  assert.equal(count(T.near * 0.5).length, N);
  assert.ok(count(T.near * 0.5).every((L) => L.band === 0 && L.widen === 1));
  const mid = count((T.near + T.mid) / 2);
  assert.ok(Math.abs(mid.length / N - T.midFrac) < 0.01 && mid.every((L) => L.band === 1 && L.widen > 1), `${mid.length} in the middle band`);
  const far = count((T.mid + T.far) / 2);
  assert.ok(Math.abs(far.length / N - T.farFrac) < 0.01 && far.every((L) => L.band === 2 && L.widen > mid[0].widen));
  assert.equal(count(T.far + 1).length, 0);
  assert.equal(coverBand(T.far + 1, T), -1);
  assert.ok(coverLod(T.far * 0.99, 0, T).scale < 0.2, 'a far one shrinks away at its end');
  // the stand-ins: far simpler than the middle's, the middle's than a full tuft
  assert.ok(crossCard().attributes.position.count / 3 <= 4 && midTuft().attributes.position.count / 3 <= 28);
});

test('the grass by distance: full tufts near, simpler ones and cards further, cheaper than all of it in full (render/groundCover.js)', () => {
  const S = seed(7);
  // a meadow 300 m across, a tuft every ~1.2 m
  const grassTufts = [];
  for (let x = 0; x < 300; x += 1.2) for (let z = 0; z < 300; z += 1.2) grassTufts.push({ p: [x + Math.random() * 0.6, 0, z + Math.random() * 0.6], k: Math.floor(Math.random() * GRASS_KINDS.length), s: 0.8 + 0.4 * Math.random(), yaw: Math.random() * 6.28 });
  S.restore();
  const world = { grassTufts, mushrooms: [], flowers: [], groundCoverVersion: 0 };
  const run = (name) => {
    const G = new GroundCoverRenderer(new THREE.Group(), null, { name });
    G.setWorld(world);
    G.update([150, 1.7, 150]);
    let t = 0;
    for (const p of G.pools) if (p.mesh.visible) t += p.mesh.count * tris(p.mesh);
    return { ...G.stats, tris: t, G };
  };
  const med = run('medium'), ultra = run('ultra'), lowest = run('lowest');
  const T = GRASS_TIERS.medium;
  assert.ok(med.near > 0 && med.mid > 0 && med.far > 0, JSON.stringify(med));
  // (the far cards reach far past the full tufts: the meadow does not end where they do)
  const far = med.G.farPool.mesh.instanceMatrix.array;
  let dmax = 0;
  for (let i = 0; i < med.far; i++) dmax = Math.max(dmax, Math.hypot(far[i * 16 + 12] - 150, far[i * 16 + 14] - 150));
  assert.ok(dmax > T.mid && dmax < T.far, `the cards out to ${dmax.toFixed(0)} m`);
  // the counts by the tier: the middle ring's share, the far's
  const area = (a, b) => Math.PI * (b * b - a * a) / 1.44;
  assert.ok(Math.abs(med.mid / (area(T.near, T.mid) * T.midFrac) - 1) < 0.2, `mid ${med.mid} of ~${(area(T.near, T.mid) * T.midFrac).toFixed(0)}`);
  assert.ok(Math.abs(med.far / (area(T.mid, T.far) * T.farFrac) - 1) < 0.25, `far ${med.far}`);
  assert.ok(ultra.instances > med.instances && med.instances > lowest.instances, `ultra ${ultra.instances} > medium ${med.instances} > lowest ${lowest.instances}`);
  // cheaper than drawing every tuft to the far band in full
  const allFull = area(0, T.far) * (med.G.pools.filter((p) => p.group === 'grass').reduce((s, p) => s + tris(p.mesh), 0) / GRASS_KINDS.length);
  assert.ok(med.tris < allFull * 0.15, `${med.tris} triangles against ${allFull.toFixed(0)} all in full`);
  // a tier switch moves the bands
  med.G.setQuality({ name: 'lowest' });
  med.G.update([150, 1.7, 150]);
  assert.equal(med.G.stats.instances, lowest.instances);
});

const reefWorld = () =>
  createSimulation({
    world: { size: [40, 12, 40], h: 0.4, ground: 'none' },
    weather: { windSpeed: 0 },
    noFire: true,
    objects: [{ type: 'terrain', params: reefTerrain({ width: 40, depth: 40, seaLevel: 8.5, land: 8, shallows: 16, deep: 6, slope: 8 }), x: 20, z: 20 }],
  }).world;

test('a reef’s bed: sea grass of two kinds, sea whips on the crest, shells, rubble, sponges and stones by its zones, all under water', () => {
  const w = reefWorld();
  const { blades, bed } = undersea(w);
  const kinds = new Set(blades.map((b) => BLADES[b.kind].id));
  for (const k of ['eelgrass', 'turtleGrass', 'kelp', 'seaWhip']) assert.ok(kinds.has(k), `${k} on the reef (${[...kinds]})`);
  // (the bed's kinds its file's: nature/sea/sea-bed, render/coverFigures.js)
  const by = (id) => bed.filter((o) => seabedKinds()[o.kind].id === id);
  assert.ok(bed.length > 50, `${bed.length} things on the bed`);
  // (as they are: sea grass in tufts 18-60 cm tall, its blades 5-12 mm wide; cowries 2-8 cm, conches 10-30 cm, half in the sand)
  for (const b of blades.filter((b) => b.kind === 1 || b.kind === 2)) assert.ok(b.h <= 0.6 && b.w * 0.009 >= 0.005 && b.w * 0.009 <= 0.0125, JSON.stringify(b));
  for (const o of by('cowrie')) assert.ok(o.s >= 0.02 && o.s <= 0.08);
  for (const o of by('conch')) assert.ok(o.s >= 0.1 && o.s <= 0.3);
  // the corals by shape, grown from the rock (their feet in it)
  const { heads } = undersea(w);
  assert.ok(new Set(heads.map((H) => H.shape)).size >= 3, 'brain, staghorn, table, fan');
  for (const id of ['cowrie', 'rubble', 'sponge', 'stone']) assert.ok(by(id).length > 0, `${id}s on the bed`);
  // all inside the reef's box, under water
  const box = w.seaSpawns[0].box;
  for (const o of bed) {
    assert.ok(o.x >= box[0] - 0.5 && o.x <= box[2] + 0.5 && o.z >= box[1] - 0.5 && o.z <= box[3] + 0.5);
    assert.ok(o.y + o.s < (w.sea?.level ?? 1e9), 'under the water');
  }
  // each kind one mesh, drawn near the eye only
  const D = new UnderseaDressing(new THREE.Group());
  D.setWorld(w);
  assert.equal(D.bedMeshes.filter(Boolean).length, new Set(bed.map((o) => o.kind)).size, 'one instanced mesh a kind');
  for (const M of D.bedMeshes.filter(Boolean)) assert.equal(M.geometry, D.bedGeos[D.bedMeshes.indexOf(M)], 'the kind’s own geometry, not a copy');
  D.update(1, w, [20, 7.5, 24]);
  assert.ok(D.stats.bedDrawn > 0 && D.stats.near > 0);
  // the coral heads: none past the tier's limit, fewer on a lower tier
  const T = SEABED_TIERS.medium;
  for (const L of D.headMeshes.filter(Boolean).flat()) for (let i = 0; i < L.count; i++) assert.ok(Math.hypot(L.instanceMatrix.array[i * 16 + 12] - 20, L.instanceMatrix.array[i * 16 + 14] - 24) < T.coralFar + 1);
  const medHeads = D.stats.headsDrawn;
  D.setQuality({ name: 'lowest' });
  D.update(1.5, w, [20, 7.5, 24]);
  assert.ok(D.stats.headsDrawn < medHeads, `lowest ${D.stats.headsDrawn} < medium ${medHeads}`);
  D.update(2, w, [20, 7.5, 600]);
  assert.equal(D.stats.bedDrawn, 0, 'none drawn from far off');
  assert.equal(D.stats.near + D.stats.mid + D.stats.far, 0);
});

test('the sea’s plants follow the current (world.sea.current) and the waves’ surge, not a fixed swell', () => {
  const w = reefWorld();
  const D = new UnderseaDressing(new THREE.Group());
  D.setWorld(w);
  w.sea.current = [0.6, -0.2];
  D.update(0, w, [20, 7, 24]);
  assert.deepEqual([D.uniforms.uCur.value.x, D.uniforms.uCur.value.y].map((v) => +v.toFixed(6)), [0.6, -0.2], 'the current at once, the first frame');
  // the current turns: the plants follow it, eased over a second or two
  w.sea.current = [-0.4, 0.3];
  D.update(0.1, w, [20, 7, 24]);
  assert.ok(D.uniforms.uCur.value.x < 0.6 && D.uniforms.uCur.value.x > -0.4, 'easing');
  for (let t = 0.2; t < 6; t += 0.1) D.update(t, w, [20, 7, 24]);
  assert.ok(Math.abs(D.uniforms.uCur.value.x + 0.4) < 0.01 && Math.abs(D.uniforms.uCur.value.y - 0.3) < 0.01, 'followed');
  // a river's current where the eye is adds to it (sim/stirrers.js waterStirAt)
  w.stirrers = [{ kind: 'vortex', p: [26, 7, 24], radius: 12, strength: 2 }];
  for (let t = 6; t < 12; t += 0.1) D.update(t, w, [20, 7, 24]);
  assert.ok(Math.hypot(D.uniforms.uCur.value.x + 0.4, D.uniforms.uCur.value.y - 0.3) > 0.01, 'a whirlpool’s current added');
  w.stirrers = [];
  // the surge: the sea's biggest wave
  const waves = { uSeaOn: { value: 1 }, uTime: { value: 42 }, uWaves: { value: [new THREE.Vector4(1, 0, 0.2, 0.3), new THREE.Vector4(0, 1, 0.1, 0.8), new THREE.Vector4()] } };
  D.update(12.1, w, [20, 7, 24], waves);
  assert.deepEqual(D.uniforms.uSurge.value.toArray(), [0, 1, 0.1, 0.8]);
  assert.equal(D.uniforms.uSurgeT.value, 42);
  D.update(12.2, w, [20, 7, 24], { ...waves, uSeaOn: { value: 0 } });
  assert.equal(D.uniforms.uSurge.value.w, 0, 'no sea drawn: no surge');
  // each blade its own stiffness: kelp limp, a sea whip stiff
  assert.ok(BLADES.find((b) => b.id === 'kelp').flex > BLADES.find((b) => b.id === 'turtleGrass').flex && BLADES.find((b) => b.id === 'turtleGrass').flex > BLADES.find((b) => b.id === 'seaWhip').flex);
  // the shader reads them (no fixed swell: the current's lean and the surge's orbit)
  const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>\n#include <project_vertex>\n', fragmentShader: '#include <common>\n' };
  D.bladeMat.onBeforeCompile(sh, null);
  assert.equal(sh.uniforms.uCur, D.uniforms.uCur);
  assert.match(sh.vertexShader, /uCur/);
  assert.match(sh.vertexShader, /inverse\(mat3\(instanceMatrix\)\)/);
});
