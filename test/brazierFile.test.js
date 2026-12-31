// The bronze brazier from its file (FEAT-200): props/lights/bronze-brazier, its legs and bowl laid by its layout for a
// placement's height and radius (git e0001b44:scripts/makeBrazierFile.mjs made it from models/brazier.js's old prims; --check
// compares the voxels with them); its fire its model file's (public/library/models/brazier.json).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MODELS } from '../src/models/index.js';
import { buildScene } from '../src/models/voxelizer.js';
import { BUILDING_FILES, buildingPoints } from '../src/models/buildingFile.js';
import { materialId } from '../src/sim/materials.js';

// (its model file, public/library/models/brazier.json: WP-MODELFILES3)
const brazier = MODELS.brazier;
const BRAZIER_FILE = 'props/lights/bronze-brazier';

const brassVoxels = (params, h = 0.05) => {
  const { world: w } = buildScene({ world: { size: [3, 3, 3], h, ground: 'none' }, objects: [{ type: 'brazier', params, x: 1.5, z: 1.5 }] });
  const brass = materialId('brass');
  let n = 0, top = 0;
  for (let i = 0; i < w.mat.length; i++)
    if (w.mat[i] === brass) {
      n++;
      top = Math.max(top, Math.floor(i / w.nx) % w.ny); // (i = x + nx (y + ny z))
    }
  return { n, top: (top + 1) * h, w };
};

test('the brazier is a file: its entry names its parameters, its layout its legs and bowl, its heater point; the page reads it before a scene', () => {
  const E = JSON.parse(readFileSync(new URL(`../public/library/objects/${BRAZIER_FILE}/entry.json`, import.meta.url), 'utf8'));
  assert.deepEqual(Object.keys(E.params), ['height', 'radius']);
  assert.deepEqual(E.layout.parts.map((p) => p.object), ['props/lights/parts/brazier-legs', 'props/lights/parts/brazier-bowl']);
  assert.ok(E.parts.every((p) => p.tags.includes('drawn')), 'its own mesh drawn only: its voxels are its pieces');
  assert.ok(BUILDING_FILES.includes(BRAZIER_FILE));
  const M = JSON.parse(readFileSync(new URL('../public/library/models/brazier.json', import.meta.url), 'utf8'));
  assert.equal(M.shape.id, BRAZIER_FILE, 'its model file names its entry: no shape built in code');
  assert.equal(brazier.file, BRAZIER_FILE);
});

test('its voxels as the old code made them (within 15 % at 5 cm), taller and wider with its parameters; the fire where the file says', () => {
  // (the old prims' counts at h 0.05, models/brazier.js at e6aaeb88: makeBrazierFile.mjs --check)
  for (const [p, old] of [[{ height: 0.95, radius: 0.3 }, 315], [{ height: 0.9, radius: 0.4 }, 468], [{ height: 0.95, radius: 0.35 }, 374]]) {
    const { n } = brassVoxels(p);
    assert.ok(Math.abs(n - old) <= old * 0.15, `${JSON.stringify(p)}: ${n} brass voxels against ${old}`);
  }
  const lo = brassVoxels({ height: 0.6, radius: 0.3 }), hi = brassVoxels({ height: 1.4, radius: 0.3 });
  assert.ok(hi.top > lo.top + 0.6, `its rim up with its height (${lo.top.toFixed(2)} → ${hi.top.toFixed(2)} m)`);
  assert.ok(Math.abs(hi.top - 1.4) <= 0.1, `its rim at 1.4 m (${hi.top})`);
  const b = brazier.build({ height: 1.2, radius: 0.4, lit: true, smoke: 0.9 }, { h: 0.05 });
  assert.equal(b.heaters.length, 1);
  assert.deepEqual(b.heaters[0].pos.map((v) => +v.toFixed(6)), [0, 1.15, 0]);
  assert.deepEqual(buildingPoints(BRAZIER_FILE, 'heater', { height: 1.2, radius: 0.4 })[0].position.map((v) => +v.toFixed(6)), [0, 1.15, 0]);
  assert.ok(Math.abs(b.heaters[0].power - 2500 * (0.4 / 0.3) ** 2) < 1e-6);
  assert.equal(b.heaters[0].smokeYield, 0.9);
  assert.equal(brazier.build({ lit: false }, { h: 0.05 }).heaters.length, 0, 'unlit: no fire');
});

test("the catapult's brazier: its voxels moved beside the frame, its fire with them", () => {
  const { world: w } = buildScene({ world: { size: [16, 6, 20], h: 0.1, ground: 'none' }, objects: [{ type: 'catapult', params: {}, x: 8, z: 10 }] });
  const brass = materialId('brass');
  let n = 0;
  const c = [0, 0, 0];
  for (let i = 0; i < w.mat.length; i++)
    if (w.mat[i] === brass) {
      n++;
      c[0] += i % w.nx;
      c[2] += Math.floor(i / (w.nx * w.ny));
    }
  assert.ok(n > 30, `its brazier's voxels (${n})`);
  // (the brazier at [2.4, 0, -2.6] from the catapult's middle, the catapult at x 8, z 10: about x 10.4, z 7.4)
  const x = (c[0] / n + 0.5) * w.h, z = (c[2] / n + 0.5) * w.h;
  assert.ok(Math.abs(x - 10.4) < 0.4 && Math.abs(z - 7.4) < 0.4, `beside the frame (${x.toFixed(2)}, ${z.toFixed(2)})`);
});
