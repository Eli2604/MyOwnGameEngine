import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createSimulation } from '../src/sim/createSimulation.js';
import { undersea, UnderseaDressing } from '../src/render/underseaDressing.js';

test('the undersea grounds dressed: kelp and sea grass as blades, coral as heads, all under the water', () => {
  const sim = createSimulation({
    world: { size: [24, 8, 24], h: 0.25, ground: 'soil' },
    weather: { ambient: 20 },
    objects: [{ type: 'terrain', x: 12, z: 12, params: { width: 24, depth: 24, base: 3, surface: 'grass', level: -0.3, areas: [
      { name: 'Lagoon', shape: 'rectangle', x: 0, z: 0, width: 20, depth: 20, height: -2.4, slope: 2, surface: 'seagrass', level: -0.3 },
      { name: 'Kelp', shape: 'rectangle', x: -5, z: 3, width: 5, depth: 5, height: -0.6, slope: 0, surface: 'kelp', level: -0.3 },
      { name: 'Reef', shape: 'ellipse', x: 4, z: 3, width: 5, depth: 5, height: 0.5, slope: 1, surface: 'coral', level: -0.3 },
    ] } }],
  });
  const w = sim.world;
  const { blades, heads } = undersea(w);
  const kelp = blades.filter((b) => b.kind === 0), grass = blades.filter((b) => b.kind === 1 || b.kind === 2);
  assert.ok(grass.some((b) => b.kind === 1) && grass.some((b) => b.kind === 2), 'eelgrass and turtle grass mixed on the sea-grass bed');
  assert.ok(kelp.length > 15, `${kelp.length} kelp tufts`);
  assert.ok(grass.length > 100, `${grass.length} sea-grass tufts`);
  assert.ok(heads.length > 20, `${heads.length} coral heads`);
  const mean = (L) => L.reduce((s, b) => s + b.h, 0) / L.length;
  assert.ok(mean(kelp) > mean(grass), `kelp the taller (${mean(kelp).toFixed(2)} m against ${mean(grass).toFixed(2)})`);
  // the same every build
  assert.deepEqual(undersea(w).blades.slice(0, 5), blades.slice(0, 5));
  const D = new UnderseaDressing(new THREE.Group());
  D.setWorld(w);
  // (the blades in three levels of detail, the coral heads in two, refilled by the eye)
  assert.equal(D.bladeMeshes.length, 3, 'the blades near, middle and far');
  assert.ok(D.headMeshes.filter(Boolean).length >= 2, 'the corals by shape (each near and far)');
  D.update(1, w, [12, 3, 12]);
  assert.ok(D.stats.headsDrawn > 20 && D.stats.near > 50, 'drawn near the eye');
  assert.ok(D.bladeGeo.attributes.position.count > 8, 'a blade bends along its length');
});
