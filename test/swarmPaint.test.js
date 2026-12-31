import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MODELS, resolveParams } from '../src/models/index.js';
import { terrainField, newArea, areaSwarms } from '../src/world/gen/terrain/terrain.js';
import { packThreats, threatPush, ThreatMemory, swarmThreatSources, SWARM_THREATS, THREAT_FADE, THREAT_GRACE } from '../src/sim/swarmThreats.js';
import { layerFor, encodeLayer, decodeLayer, applyStroke, layerEmpty } from '../src/world/gen/terrain/terrainLayer.js';
import { swarmLayout, swarmChunks, stepSwarmChunks, swarmShare, swarmsToWorld, normalizeSwarm, SWARM_SPECIES, SWARM_KEEP, SWARM_CAP } from '../src/world/gen/terrain/swarmPaint.js';
import { groundSampler, waterSampler, TOOLS } from '../src/editor/terrainMode.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { SwarmRenderer, SWARM_TIERS } from '../src/render/swarms.js';
import * as THREE from 'three';

/**
 * Insects and small fish schools as painted regions (PLAN3 HM part d, FEAT-208 d): the Terrain
 * editor's Swarm brush keeps a population in a painted region (kind, density, species mix), fish
 * only in water; the terrain lays its groups out when it builds; they are spawned in chunks near
 * the eye and despawned far off, and drawn one instanced draw a species, posed in the GPU.
 */
const H = 0.5;
// a coast: land in the north (z < -14), the sea over a 1 m deep bed, deep water in the south
const coast = (over = {}) =>
  resolveParams(MODELS.terrain, {
    width: 60, depth: 60, base: 6, surface: 'sand', sea: true, level: 1,
    areas: [
      newArea({ name: 'Land', shape: 'rectangle', x: 0, z: -22, width: 60, depth: 16, height: 2.5, slope: 4, surface: 'grass' }),
      newArea({ name: 'Deep', shape: 'rectangle', x: 0, z: 20, width: 60, depth: 20, height: -4, slope: 10, surface: 'keep' }),
    ],
    ...over,
  });
const samplers = (p) => {
  const F = terrainField(p, H);
  return [groundSampler(F), waterSampler(F, p)];
};

test('the Swarm brush is a Terrain tool; fish are refused on land, insects are kept anywhere', () => {
  assert.ok(TOOLS.some(([k]) => k === 'swarm'));
  const p = coast();
  const [g, wt] = samplers(p);
  const D = layerFor(p);
  const r = applyStroke(D, { tool: 'swarm', kind: 'fish', points: [[0, -24], [10, -24]], radius: 5 }, g, wt);
  assert.equal(r.refused, 'land');
  assert.ok(layerEmpty(D), 'nothing kept');
  const i = applyStroke(D, { tool: 'swarm', kind: 'insects', points: [[-10, -24], [10, -24]], radius: 5, density: 2, mix: { butterfly: 1, midge: 0.5, minnow: 1 } }, g, wt);
  assert.equal(i.refused, null);
  assert.equal(D.swarms.length, 1);
  const R = D.swarms[0];
  assert.equal(R.kind, 'insects');
  assert.deepEqual(R.mix, { butterfly: 1, midge: 0.5 }, 'a fish dropped from an insects mix');
  assert.ok(R.area > 150 && R.area < 320, `area ${R.area}`);
  // fish in the sea: its area only what is under water
  const f = applyStroke(D, { tool: 'swarm', kind: 'fish', points: [[-10, 4], [10, 4]], radius: 6, density: 1 }, g, wt);
  assert.equal(f.refused, null);
  assert.equal(D.swarms.length, 2);
  // saved with the layer and read back the same
  const L = encodeLayer(D);
  const back = decodeLayer(JSON.parse(JSON.stringify(L)));
  assert.deepEqual(back.swarms, D.swarms);
  // a second stroke over the same insects grows that region (no new one) and takes its settings
  applyStroke(D, { tool: 'swarm', kind: 'insects', points: [[10, -24], [20, -24]], radius: 5, density: 3 }, g, wt);
  assert.equal(D.swarms.length, 2);
  assert.equal(D.swarms[0].density, 3);
  assert.ok(D.swarms[0].area > R.area - 1);
  // erased: its dabs under the eraser gone, a region with none left dropped
  applyStroke(D, { tool: 'erase', points: [[-10, -24], [20, -24]], radius: 8 }, g, wt);
  assert.equal(D.swarms.length, 1);
  assert.equal(D.swarms[0].kind, 'fish');
});

test('the layout: groups by density × area, the mix kept, fish in the water, insects over the ground; the same each time', () => {
  const p = coast();
  const [g, wt] = samplers(p);
  const D = layerFor(p);
  applyStroke(D, { tool: 'swarm', kind: 'fish', points: [[-12, 4], [12, 4]], radius: 8, density: 2, mix: { minnow: 1, sardine: 1 } }, g, wt);
  applyStroke(D, { tool: 'swarm', kind: 'insects', points: [[-12, -24], [12, -24]], radius: 6, density: 3, mix: { butterfly: 1, dragonfly: 1, midge: 1 } }, g, wt);
  const [F, I] = D.swarms.map((R) => swarmLayout(R, g, wt));
  const want = (R) => Math.round((R.density * R.area) / 100);
  assert.ok(Math.abs(F.groups - want(D.swarms[0])) <= 2, `${F.groups} schools for ${want(D.swarms[0])}`);
  assert.ok(Math.abs(I.groups - want(D.swarms[1])) <= 2);
  assert.deepEqual(Object.keys(F.species).sort(), ['minnow', 'sardine']);
  assert.ok(Object.keys(I.species).length === 3);
  for (const A of Object.values(F.species))
    for (let o = 0; o < A.length; o += 12) {
      const x = A[o], y = A[o + 1] + A[o + 5], z = A[o + 2];
      assert.ok(y > g(x, z) && y < wt(x, z), `a fish at ${y.toFixed(2)} between ${g(x, z).toFixed(2)} and ${wt(x, z).toFixed(2)}`);
    }
  for (const [k, A] of Object.entries(I.species))
    for (let o = 0; o < A.length; o += 12) assert.ok(A[o + 1] >= g(A[o], A[o + 2]) + SWARM_SPECIES[k].rise[0] - 1e-3, `${k} over the ground`);
  // a midge cloud: many together, a dragonfly alone
  assert.ok(I.species.midge.length / 12 > I.species.dragonfly.length / 12);
  // deterministic
  const again = swarmLayout(D.swarms[0], g, wt);
  assert.deepEqual([...again.species.minnow], [...F.species.minnow]);
  // capped
  const huge = normalizeSwarm({ kind: 'insects', discs: [[0, 0, 200]], density: 20, area: 120000, mix: { midge: 1 } });
  assert.ok(swarmLayout(huge, () => 0).count <= SWARM_CAP);
});

test('the terrain builds its swarms, the world gets them in its frame (and a terrain area left alone)', () => {
  const p = coast();
  const [g, wt] = samplers(p);
  const D = layerFor(p);
  applyStroke(D, { tool: 'swarm', kind: 'fish', points: [[0, 4]], radius: 8, density: 3 }, g, wt);
  p.layer = encodeLayer(D);
  const out = MODELS.terrain.build(p, { h: H });
  assert.equal(out.swarms.length, 1);
  assert.equal(out.swarms[0].kind, 'fish');
  assert.equal(MODELS.terrain.build(coast(), { h: H }).swarms, undefined, 'none without a region');
  // into a world: moved by the object's place
  const w = {};
  swarmsToWorld(w, out.swarms, (x, y, z) => [x + 100, y + 2, z + 50], 3);
  const A0 = out.swarms[0].species.minnow, A1 = w.swarms[0].species.minnow;
  assert.ok(Math.abs(A1[0] - A0[0] - 100) < 1e-4 && Math.abs(A1[1] - A0[1] - 2) < 1e-4 && Math.abs(A1[2] - A0[2] - 50) < 1e-4);
  assert.equal(A1[4], A0[4], 'offsets not moved');
  assert.equal(w.swarms[0].box[0], out.swarms[0].box[0] + 100);
  // laid again for the same owner: replaced, not added
  swarmsToWorld(w, out.swarms, (x, y, z) => [x, y, z], 3);
  swarmsToWorld(w, out.swarms, (x, y, z) => [x, y, z], 4);
  assert.equal(w.swarms.length, 2);
  swarmsToWorld(w, [], (x, y, z) => [x, y, z], 4);
  assert.equal(w.swarms.length, 1);
});

test('a painted region spawns near the eye and despawns far off (by chunks, with a margin)', () => {
  const sim = (() => {
    const p = coast();
    const [g, wt] = samplers(p);
    const D = layerFor(p);
    applyStroke(D, { tool: 'swarm', kind: 'insects', points: [[-10, -24], [10, -24]], radius: 6, density: 4 }, g, wt);
    p.layer = encodeLayer(D);
    return createSimulation({ world: { size: [60, 16, 60], h: H, ground: 'none' }, weather: { windSpeed: 0 }, noFire: true, objects: [{ type: 'terrain', params: p, x: 30, z: 30 }] });
  })();
  const w = sim.world;
  assert.equal(w.swarms.length, 1);
  const sp = w.swarms[0];
  assert.ok(sp.box[1] > 0 && sp.box[3] < 20, `in the world's frame: ${sp.box}`);
  const chunks = swarmChunks(sp);
  assert.ok(chunks.length >= 2);
  const n = chunks.reduce((s, c) => s + Object.values(c.idx).reduce((a, v) => a + v.length, 0), 0);
  assert.equal(n, sp.count);
  const on = new Set();
  const cz = (sp.box[1] + sp.box[3]) / 2;
  // far: none
  let r = stepSwarmChunks(sp, [30, 10, cz + 400], on);
  assert.equal(r.on, 0);
  // over it: all its chunks on
  r = stepSwarmChunks(sp, [30, 10, cz], on);
  assert.equal(r.on, chunks.length);
  assert.ok(r.spawned === chunks.length && r.changed);
  // a little past near: kept (the margin), nothing changes
  const edge = sp.box[3] + sp.near * 1.1;
  r = stepSwarmChunks(sp, [30, 10, edge], on);
  assert.equal(r.changed, false);
  // far past near × SWARM_KEEP: gone
  r = stepSwarmChunks(sp, [30, 10, sp.box[3] + sp.near * SWARM_KEEP + 20], on);
  assert.equal(r.on, 0);
  assert.equal(r.despawned, chunks.length);
});

test('the weather: insects by the season, day and night species, fish always', () => {
  const day = { season: 'summer', T: 22, elevation: 40, flying: 1 };
  const night = { ...day, elevation: -20 };
  assert.equal(swarmShare('butterfly', day), 1);
  assert.equal(swarmShare('butterfly', night), 0);
  assert.equal(swarmShare('moth', night), 1);
  assert.equal(swarmShare('moth', day), 0);
  assert.equal(swarmShare('midge', { ...day, season: 'winter' }), 0);
  assert.equal(swarmShare('midge', { ...day, T: 4 }), 0);
  assert.equal(swarmShare('minnow', { ...night, season: 'winter' }), 1);
  assert.equal(swarmShare('butterfly', null), 1);
});

test('the renderer: one draw a species, filled only when a chunk comes or goes; posed in the shader', () => {
  const p = coast();
  const [g, wt] = samplers(p);
  const D = layerFor(p);
  applyStroke(D, { tool: 'swarm', kind: 'insects', points: [[-10, -24], [10, -24]], radius: 6, density: 4, mix: { butterfly: 1, midge: 1 } }, g, wt);
  applyStroke(D, { tool: 'swarm', kind: 'fish', points: [[-10, 4], [10, 4]], radius: 6, density: 2, mix: { minnow: 1 } }, g, wt);
  p.layer = encodeLayer(D);
  const w = {};
  swarmsToWorld(w, MODELS.terrain.build(p, { h: H }).swarms, (x, y, z) => [x, y, z], 0);
  const root = new THREE.Group();
  const R = new SwarmRenderer(root);
  R.setTier('high');
  const total = w.swarms.reduce((s, q) => s + q.count, 0);
  // far: nothing drawn
  R.update(w, 0, [0, 10, 900], null);
  assert.equal(R.stats.draws, 0);
  // over them: a draw a species, every instance
  R.update(w, 0.1, [0, 10, -10], null);
  assert.equal(R.stats.draws, 3);
  assert.equal(R.stats.instances, total);
  const meshes = root.getObjectByName('swarms').children.filter((m) => m.visible);
  assert.equal(meshes.length, 3);
  assert.ok(meshes.every((m) => m.geometry.instanceCount > 0 && m.geometry.getAttribute('aHome') && m.frustumCulled === false));
  // the shader poses them: the vertex shader carries the path and the wings' beat / the tail's wave
  const fishMesh = meshes.find((m) => m.name === 'swarm-minnow');
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader };
  fishMesh.material.onBeforeCompile(sh);
  assert.match(sh.vertexShader, /#define SW_FISH/);
  assert.match(sh.vertexShader, /vec3 transformed = swPos;/);
  assert.ok(sh.uniforms.uTime && sh.uniforms.uEye);
  // (and scattered from the threats: their uniform array, shared by every species, WP-J)
  assert.match(sh.vertexShader, new RegExp(`uniform vec4 uThreat\\[${SWARM_THREATS}\\]`));
  assert.match(sh.vertexShader, /swC \+= swPush;/);
  assert.equal(sh.uniforms.uThreat.value, R.threats);
  // standing still: no refill; a small move: none either
  const refills = R.stats.refills;
  R.update(w, 0.2, [0, 10, -10], null);
  R.update(w, 0.3, [1, 10, -10], null);
  assert.equal(R.stats.refills, refills);
  // night: the butterflies go in (the midges stay), refilled once
  R.update(w, 0.4, [1, 10, -10], { season: 'summer', T: 20, elevation: -20, flying: 1 });
  assert.equal(R.stats.refills, refills + 1);
  assert.equal(root.getObjectByName('swarm-butterfly').visible, false);
  assert.ok(root.getObjectByName('swarm-midge').visible);
  // a low tier caps each species
  R.setTier('lowest');
  R.update(w, 0.5, [1, 10, -10], null);
  for (const m of root.getObjectByName('swarms').children) assert.ok(m.geometry.instanceCount <= SWARM_TIERS.lowest.cap);
  R.dispose();
});

test('WP-E: the swarm shapes are their figure file (creatures/animals/swarms), read by the renderer', async () => {
  const { SWARMS_FIGURE } = await import('../src/render/swarms.js');
  const { partFigure } = await import('../src/render/partFigures.js');
  const F = partFigure(SWARMS_FIGURE);
  assert.ok(F, 'the figure read');
  for (const [sp, S] of Object.entries(SWARM_SPECIES)) {
    const G = F.geometries[sp] ?? F.geometries[S.shape]; // a species may borrow another's shape (the reef's chromis, anthias)
    assert.ok(G, sp);
    for (const a of ['position', 'normal', 'color', 'aWing']) assert.ok(G.attributes[a], `${sp}.${a}`);
    const W = G.attributes.aWing.array, n = W.length;
    assert.equal(G.attributes.position.array.length, n * 3);
    const wings = W.filter((v) => v > 0.5).length;
    // (an insect: its body 8 triangles, two a wing; a fish: 9, no wings)
    if (S.kind === 'fish') {
      assert.equal(wings, 0, `${sp}: no wings`);
      assert.equal(n, 27);
    } else assert.ok(wings > 0 && n - wings === 24, `${sp}: a body of 8 triangles and its wings`);
    // a unit long along +z
    const P = G.attributes.position.array;
    let lo = Infinity, hi = -Infinity;
    for (let i = 2; i < P.length; i += 3) (lo = Math.min(lo, P[i])), (hi = Math.max(hi, P[i]));
    assert.ok(Math.abs(hi - lo - 1) < 0.25, `${sp}: about a unit long (${hi - lo})`);
  }
  // the renderer's pool shares the figure's arrays
  const R = new SwarmRenderer(new THREE.Group());
  assert.ok(R.filesReady({ swarms: [{}] }));
  const P = R.pool('moth');
  assert.equal(P.geo.getAttribute('position').array, F.geometries.moth.attributes.position.array);
  R.dispose();
});

/* ---- WP-J (FEAT-207): the swarms scatter from threats (one input for every species), and areas' Wildlife ---- */

test('the threats\' uniform: the nearest the eye packed first, zeros after; a threat fades after it is gone', () => {
  const eye = [0, 0, 0];
  const list = Array.from({ length: 12 }, (_, k) => ({ p: [k * 10, 0, 0], r: 2 }));
  const P = packThreats(list, eye);
  assert.equal(P.length, SWARM_THREATS * 4);
  assert.deepEqual([...P.subarray(0, 4)], [0, 0, 0, 2]);
  assert.deepEqual([...P.subarray(4, 8)], [10, 0, 0, 2]);
  assert.equal(P[(SWARM_THREATS - 1) * 4], (SWARM_THREATS - 1) * 10, 'the eighth nearest last');
  const Q = packThreats([{ p: [5, 0, 0], r: 1 }, { p: [1, 0, 0], r: 0 }, { p: [NaN, 0, 0], r: 3 }], eye);
  assert.deepEqual([...Q.subarray(0, 8)], [5, 0, 0, 1, 0, 0, 0, 0], 'no reach or no place: left out');
  // the memory: full while seen, then fading to nothing over THREAT_FADE
  const T = new ThreatMemory();
  T.update([{ key: 'a', p: [3, 0, 0], r: 4 }], 0, eye);
  assert.equal(T.update([], THREAT_GRACE, eye)[3], 4, 'full just after');
  const half = T.update([], THREAT_GRACE + THREAT_FADE / 2, eye)[3];
  assert.ok(Math.abs(half - 2) < 1e-6, `half way: ${half}`);
  assert.equal(T.update([], THREAT_GRACE + THREAT_FADE + 0.01, eye)[3], 0, 'gone');
  assert.equal(T.list.size, 0);
});

test('the push (the shader\'s, in JS): out of a threat\'s sphere, none past its reach, fish mostly sideways', () => {
  const P = packThreats([{ p: [0, 0, 0], r: 4 }], [0, 0, 0]);
  const near = threatPush(P, [1, 0, 0]);
  assert.ok(near[0] > 0.5 && Math.abs(near[2]) < 1e-9, `away: ${near}`);
  assert.deepEqual(threatPush(P, [5, 0, 0]), [0, 0, 0]);
  const up = threatPush(P, [0, 1, 1]);
  const upI = threatPush(P, [0, 1, 1], false);
  assert.ok(up[1] < upI[1] * 0.5, 'a fish pushed up less than an insect');
  // (the shader carries the same: its uniform array and the push)
  const R = new SwarmRenderer(new THREE.Group());
  assert.equal(R.threats.length, SWARM_THREATS * 4);
  R.update({ swarms: [] }, 0, [0, 0, 0], null, P);
  R.dispose();
});

test('the threats\' sources: you, the people on foot, the eye, a splash; insects and fish alike', () => {
  const p = coast();
  const sim = createSimulation({ world: { size: [60, 14, 60], h: 0.5, ground: 'none' }, weather: { windSpeed: 0 }, noFire: true, objects: [{ type: 'terrain', params: p, x: 30, z: 30 }] });
  const w = sim.world;
  w.time = 5;
  (w.noises ??= []).push({ p: [30, 7, 40], dB: 100, time: 4.5, kind: 'splash' }, { p: [10, 7, 10], dB: 50, time: 4.9, kind: 'step' });
  const S = swarmThreatSources(sim, [30, 9, 30]);
  assert.ok(S.some((s) => s.kind === 'eye' && s.r > 0));
  const sp = S.find((s) => s.kind === 'noise');
  assert.ok(sp && sp.r >= 6, 'a loud splash');
  assert.equal(S.filter((s) => s.kind === 'noise').length, 1, 'a quiet step is not one');
  const P = new ThreatMemory().update(S, 5, [30, 9, 30]);
  assert.ok(P[3] > 0 && P[7] > 0);
});

test('an area\'s Wildlife names its swarms: fish where there is water, insects anywhere; other names left', () => {
  const p = coast({ areas: [...coast().areas, newArea({ name: 'Bay', shape: 'rectangle', x: 0, z: 6, width: 30, depth: 12, height: 0, slope: 2, surface: 'keep', wildlife: 'sardine, chromis, butterflies, deer', wildlifeDensity: 300 })] });
  const R = areaSwarms(p);
  assert.equal(R.length, 2);
  const fish = R.find((r) => r.kind === 'fish');
  assert.deepEqual(Object.keys(fish.mix).sort(), ['chromis', 'sardine']);
  assert.deepEqual(Object.keys(R.find((r) => r.kind === 'insects').mix), ['butterfly']);
  assert.equal(areaSwarms(coast()).length, 0, 'no Wildlife: none');
  const out = MODELS.terrain.build(p, { h: H });
  const L = out.swarms.find((s) => s.id === fish.id);
  assert.ok(L?.count > 0, 'laid out');
  const [g, wt] = samplers(p);
  for (const A of Object.values(L.species)) for (let o = 0; o < A.length; o += 12) assert.ok(wt(A[o], A[o + 2]) > g(A[o], A[o + 2]), 'in the water');
});
