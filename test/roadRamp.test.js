import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { meshChunk, LAID_GROUND } from '../src/render/mesher.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { WorldSurface } from '../src/render/worldSurface.js';
import { smoothGround } from '../src/sim/cars.js';
import { F_GROUND } from '../src/sim/world.js';
import { MAT } from '../src/sim/materials.js';
import { terraceRamp } from '../src/sim/groundRamp.js';

/**
 * FEAT-48: a road the terrain lays up a hill (its paving, its asphalt: concrete voxels) is drawn and
 * driven as a ramp, as the earth beside it is, not as the 0.25 m steps of its voxels; a kerb, a slab,
 * a floor (concrete that is not the terrain's) stay as they are.
 */

/** The top of a mesh along z = 4.5 (x: its column), of terraces one voxel high every W columns. */
function topLine(m) {
  const best = new Map();
  for (let v = 0; v < m.pos.length / 3; v++) {
    if (Math.abs(m.pos[v * 3 + 2] - 4.5) > 0.6 || m.nrm[v * 3 + 1] < 0.5) continue;
    const x = Math.round(m.pos[v * 3] * 2) / 2;
    best.set(x, Math.max(best.get(x) ?? -Infinity, m.pos[v * 3 + 1]));
  }
  return [...best.entries()].sort((a, b) => a[0] - b[0]);
}
const worstRise = (line, x0, x1) => {
  let w = 0;
  for (let k = 1; k < line.length; k++) if (line[k][0] > x0 && line[k][0] < x1) w = Math.max(w, (line[k][1] - line[k - 1][1]) / (line[k][0] - line[k - 1][0]));
  return w;
};

test('the mesher: concrete laid as ground (LAID_GROUND) is ramped as earth is; concrete not so laid keeps its steps', () => {
  const W = 8;
  const top = (x) => 20 + Math.floor(x / W);
  const box = [16, 10, 0, 56, 30, 9];
  const earth = meshChunk((x, y, z) => (y <= top(x) ? 1 : 0), box, { groundOf: (mt) => mt === 1, h: 1 });
  const laid = meshChunk((x, y, z) => (y <= top(x) ? (y === top(x) ? 2 | LAID_GROUND : 1) : 0), box, { groundOf: (mt) => mt === 1, sharpOf: (mt) => (mt === 2 ? 1 : 0), h: 1 });
  const slab = meshChunk((x, y, z) => (y <= top(x) ? (y === top(x) ? 2 : 1) : 0), box, { groundOf: (mt) => mt === 1, sharpOf: (mt) => (mt === 2 ? 1 : 0), h: 1 });
  const [E, L, S] = [earth, laid, slab].map(topLine);
  // (the mean slope 1/8: a step one voxel high within a column rises 1 per column)
  assert.ok(worstRise(E, 24, 48) < 0.25, `earth a ramp (${worstRise(E, 24, 48).toFixed(2)})`);
  assert.ok(worstRise(L, 24, 48) < 0.25, `laid concrete a ramp (${worstRise(L, 24, 48).toFixed(2)})`);
  assert.ok(worstRise(S, 24, 48) > 0.6, `concrete not laid as ground keeps its steps (${worstRise(S, 24, 48).toFixed(2)})`);
  // (its material still concrete: drawn as the road it is)
  assert.ok(laid.mat.includes(2) && !laid.mat.some((m) => m & LAID_GROUND));
});

test('terraceRamp: a column between a terrace edge down and one up lies on the line between them; none near: NaN', () => {
  const tops = (x) => Math.floor(x / 6);
  const top = (x) => tops(x);
  // (column 9: its terrace 6..11, the edge down at 5 (4 back), up at 12 (3 on): a quarter of the way up the ramp)
  const o = terraceRamp(top, 9, 0, 24);
  assert.ok(Math.abs(o - (-0.5 + (4 - 0.5) / 6)) < 1e-9, `offset ${o}`);
  assert.ok(Number.isNaN(terraceRamp(() => 3, 0, 0, 24)), 'flat');
  assert.ok(Number.isNaN(terraceRamp(() => NaN, 0, 0, 24)), 'no ground');
});

/** A hill 1 m high (its flank from x 15 to 21) with a paved road over it and a kerb (a concrete wall 0.25 m high) beside the road. */
function hillRoad() {
  return createSimulation({
    world: { size: [60, 6, 12], h: 0.25 },
    weather: { ambient: 10, windSpeed: 0, rain: 0 },
    noFire: true,
    objects: [
      {
        type: 'terrain', x: 30, z: 6,
        params: {
          width: 60, depth: 12, base: 1, surface: 'grass',
          areas: [
            { name: 'Hill', shape: 'rectangle', x: 0, z: 0, width: 30, depth: 12, height: 2, slope: 12, profile: 'linear', surface: 'grass' },
            { name: 'Road', shape: 'rectangle', x: 0, z: 0, width: 60, depth: 5, height: 0, slope: 0, surface: 'paving' },
          ],
        },
      },
      { type: 'wall', params: { length: 3, height: 0.25, thickness: 1, material: 'concrete' }, x: 3, y: 1, z: 10.5, rotation: 0 },
    ],
  });
}

test("a terrain's paving is marked as ground (F_GROUND); a kerb of concrete beside it and the grass are not", () => {
  const w = hillRoad().world;
  const h = w.h;
  const topOf = (x, z) => {
    const cx = Math.floor(x / h), cz = Math.floor(z / h);
    for (let y = w.ny - 1; y >= 0; y--) {
      const i = cx + w.nx * (y + w.ny * cz);
      if (w.mat[i]) return i;
    }
    return -1;
  };
  for (const x of [2, 17, 30, 43]) {
    const i = topOf(x, 6);
    assert.equal(w.mat[i], MAT.concrete, `the road at ${x}`);
    assert.ok(w.flags[i] & F_GROUND, `laid as ground at ${x}`);
  }
  const k = topOf(3, 10.5);
  assert.equal(w.mat[k], MAT.concrete);
  assert.ok(!(w.flags[k] & F_GROUND), 'the kerb is not');
  assert.ok(!(w.flags[topOf(30, 1)] & F_GROUND), 'the grass is not');
});

test('the road up the hill drawn as a ramp, the wheels on the same ramp; the kerb beside it drawn flat', () => {
  const sim = hillRoad();
  const w = sim.world;
  const s = new WorldSurface(new THREE.Scene());
  s.setWorld(w);
  s.setVisible(true);
  for (let k = 0; k < 40 && !s.ready; k++) s.update(0);
  // the drawn surface's top along the road's middle (z 6) and over the kerb (z 10.5)
  const tops = (z0, dz) => {
    const best = new Map();
    for (const b of s.batches)
      if (b.mesh)
        for (const { data: D } of b.parts) {
          const P = D.e.position, Nn = D.e.normal;
          for (let k = 0; k < D.e.count; k++) {
            if (Math.abs(P[k * 3 + 2] - z0) > dz || Nn[k * 3 + 1] < 0.5) continue;
            const x = Math.round(P[k * 3] * 4) / 4;
            best.set(x, Math.max(best.get(x) ?? -Infinity, P[k * 3 + 1]));
          }
        }
    return [...best.entries()].sort((a, b) => a[0] - b[0]);
  };
  const road = tops(6, 0.15);
  const at = (L, x) => {
    const k = L.findIndex((p) => p[0] >= x);
    return L[k][1];
  };
  // (the flank: 1 m over 6 m, in 4 steps of 0.25 m; a step rises 0.25 m within 0.25 m: 1 m/m)
  assert.ok(worstRise(road, 10, 24) < 0.4, `the road drawn as a ramp up the flank (worst rise ${worstRise(road, 10, 24).toFixed(2)} m/m)`);
  assert.ok(at(road, 24) - at(road, 12) > 0.7, '(and it does rise)');
  const wheels = [];
  for (let x = 10; x <= 24; x += 0.125) wheels.push([x, smoothGround(w, x, 6, 4).y]);
  assert.ok(worstRise(wheels, 10, 24) < 0.4, `the wheels' ground a ramp too (worst rise ${worstRise(wheels, 10, 24).toFixed(2)} m/m)`);
  for (let x = 10; x <= 24; x += 0.5) {
    const d = Math.abs(smoothGround(w, x, 6, 4).y - at(road, x));
    assert.ok(d < 0.1, `the wheels on the road drawn at ${x}: ${d.toFixed(3)} m apart`);
  }
  // the kerb: its top flat at 0.25 m over the road (1.25 m), not laid onto the ground's field
  const kerb = tops(10.5, 0.3).filter(([x]) => x > 2.2 && x < 3.8);
  assert.ok(kerb.length > 3);
  for (const [x, y] of kerb) assert.ok(Math.abs(y - 1.5) < 0.05, `the kerb's top at ${x}: ${y.toFixed(3)}`);
});
