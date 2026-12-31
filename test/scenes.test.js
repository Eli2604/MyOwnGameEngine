import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SCENARIOS, cloneScene } from './scenes.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { MODELS, defaultParams } from '../src/models/index.js';
import { buildScene } from '../src/models/voxelizer.js';
import { loadCityFiles } from '../src/world/gen/city/cityFiles.js';
import { VoxelRenderer } from '../src/render/voxels.js';
import { FlameRenderer } from '../src/render/flames.js';
import { SmokeRenderer } from '../src/render/smoke.js';
import { RainRenderer } from '../src/render/rain.js';

const countOwned = (world, owner) => {
  let n = 0;
  for (let k = 0; k < world.solidCount; k++) if (world.owner[world.solids[k]] === owner) n++;
  return n;
};

test('every model builds voxels with its default parameters', () => {
  for (const type of Object.keys(MODELS)) {
    const { world } = buildScene({ world: { size: [10, 8, 10], h: 0.1 }, objects: [{ type, x: 5, z: 5 }] });
    if (type === 'enemy' || type === 'squad' || type === 'campPatrol' || type === 'climber' || type === 'actor' || type === 'throwPair' || type === 'portrait' || type === 'fightPair' || type === 'wallRunner' || type === 'clothWalker') {
      assert.ok(world.enemies.length > 0, 'enemies are characters, not voxels');
      continue;
    }
    if (type === 'weatherZone' || type === 'gravityZone' || type === 'timeZone') {
      // weather, gravity or time over an area, nothing built: the world knows it
      assert.equal((type === 'weatherZone' ? world.weatherZones : type === 'timeZone' ? world.timeZones : world.gravityZones)?.length, 1, 'a zone');
      continue;
    }
    if (type === 'candle') {
      // smaller than these voxels: it is drawn, and burns as a small flame with its light
      assert.ok(world.heaters.some((h) => h.kind === 'candle' && h.light), 'a candle in a coarse scene is its flame');
      continue;
    }
    if (type === 'groundProp') {
      // a cart, a ball or a crate that moves over the ground (sim/groundProps.js, FEAT-258): a thing of the world, its cart's horse an animal
      assert.equal(world.groundProps?.length, 1, 'a ground prop');
      assert.equal(world.animals.filter((a) => a.hitch).length, 1, 'its horse in its shafts');
      continue;
    }
    if (type === 'spiderWeb') {
      // threads, not voxels: a web hung from what is round it (sim/webs.js)
      assert.equal(world.webs.length, 1, 'a spider web is a web, not voxels');
      continue;
    }
    if (type === 'teaCup') {
      // far smaller than the voxels: drawn, its heat kept on its own (sim/tea.js)
      assert.equal(world.cups.length, 1, 'a cup of tea is a cup, not voxels');
      continue;
    }
    if (type === 'voyage') {
      // a boat and its crew on a route (src/world/transport/sea/voyages.js): put on the water when it runs, no voxels of its own
      assert.equal(world.voyageSpecs?.length, 1, 'a voyage is a route, not voxels');
      continue;
    }
    if (type === 'dragon') {
      assert.ok(world.dragons.length > 0, 'a dragon is a creature, not voxels');
      continue;
    }
    if (type === 'waterVortex' || type === 'windHose' || type === 'windJet') {
      assert.equal(world.stirrers.length, 1, 'a whirlpool, a wind hose or a jet stirs the water or the air (sim/stirrers.js), not voxels');
      continue;
    }
    if (type === 'group' || type === 'place') {
      // (objects of objects, models/composite.js: a group is what is in it, a place a world of its own)
      assert.equal(countOwned(world, 0), 0, 'nothing of its own');
      continue;
    }
    if (type === 'cable') {
      // a cable is a line of the line simulation, not voxels (models/cable.js, inert: true)
      assert.equal(countOwned(world, 0), 0, 'a cable is a line, not voxels');
      continue;
    }
    if (type === 'curve') {
      // a curve is control points for cables to follow, drawn in Edit world only (models/curve.js, WP-CABLES3)
      assert.equal(countOwned(world, 0), 0, 'a curve has no voxels');
      continue;
    }
    if (type === 'agentGroup') {
      // (a group of the 👥 Groups library, library/models/agentGroup.json: its members, no voxels; with no group in it, nothing)
      assert.equal(countOwned(world, 0), 0, 'a group is its members, not voxels');
      continue;
    }
    if (type === 'helicopter') {
      assert.equal(world.helis.length, 1, 'a helicopter flies (ai/helicopter.js) and is drawn, not voxels');
      continue;
    }
    if (type === 'camera') {
      // (a film camera for the movie: drawn in Edit world only, library/models/camera.json)
      assert.equal(countOwned(world, 0), 0, 'a film camera is no voxels');
      continue;
    }
    if (type === 'cavalry') {
      // (knights on horses, war elephants and their riders: creatures and men, not voxels: sim/mounts.js)
      assert.ok(world.animals.length >= 1 && world.enemies.length >= 1, 'mounted men are creatures, not voxels');
      continue;
    }
    if (type === 'formation') {
      // (a historic formation: its men in their ranks, not voxels: sim/formations.js)
      assert.ok(world.enemies.length >= 1 && world.enemies.every((e) => e.drill), 'a formation is men, not voxels');
      continue;
    }
    if (type === 'animal') {
      assert.ok(world.animals.length >= 1, 'an animal is a creature, not voxels');
      continue;
    }
    if (type === 'seaLife') {
      // (laid out on the sea bed when the world is ready: sim/seaLife.js)
      assert.equal(world.seaSpawns?.length, 1, 'sea life is an area of creatures and plants, not voxels');
      continue;
    }
    if (type === 'dog') {
      assert.equal(world.dogs.length, 1, 'a dog is a creature, not voxels');
      continue;
    }
    if (type === 'groundCover') {
      // mushrooms, grass tufts, wildflowers and webs are drawn, not voxels (sim/groundCover.js); its candidates come from the vegetation
      assert.ok(Array.isArray(world.mushrooms ?? []) && Array.isArray(world.grassTufts ?? []));
      continue;
    }
    if (type === 'flowerBed') {
      // flowers are drawn, not voxels (render/flowers.js); a bed's points come from the vegetation
      assert.ok(Array.isArray(world.flowers ?? []));
      continue;
    }
    if (type === 'vegetation') {
      // a patch is what it scatters: trees, shrubs, flowers, stones as objects of their own (models/vegetation.js)
      assert.ok(world.trees.length > 0, 'a vegetation patch grows trees');
      continue;
    }
    if (type === 'furniturePiece') {
      // a body, not voxels: it falls, tips, breaks and burns as one (sim/furniture.js)
      assert.ok(world.furniture?.length >= 1, 'a furniture piece is a body, not voxels');
      continue;
    }
    if (['railTrack', 'railStation', 'railBridge', 'levelCrossing', 'railTrain'].includes(type)) {
      // the railway's models are drawn from rail props (library/models/rail*.json), their walking by walk bodies:
      // built in their place they give the renderer a 'rail' prop, not voxels of their own
      const { world: rw } = buildScene({ world: { size: [10, 6, 10], h: 0.5 }, objects: [{ type, params: type === 'railTrack' ? { place: 'railway' } : {} }] });
      const n = countOwned(rw, 0), drawn = (rw.props ?? []).some((pr) => pr.type === 'rail');
      assert.ok(n > 0 || drawn, `${type} gives voxels or its rail prop`);
      continue;
    }
    if (type === 'kraken') {
      // a creature, not voxels: a 'kraken' prop the simulation makes the animal of (sim/kraken.js)
      assert.ok((world.props ?? []).some((pr) => pr.type === 'kraken'), 'a kraken is its prop, not voxels');
      continue;
    }
    if (type === 'submarine') {
      // a vessel, not voxels: a 'submarine' prop the simulation makes the boat of (src/vehicles/sub/world.js)
      assert.ok((world.props ?? []).some((pr) => pr.type === 'submarine'), 'a submarine is its prop, not voxels');
      continue;
    }
    if (type === 'giantSpider' || type === 'monkeys' || type === 'apes') {
      // creatures, not voxels: a prop the simulation makes the animal of (sim/giantSpider.js, sim/monkeys.js, sim/apes.js)
      assert.ok((world.props ?? []).some((pr) => pr.type === type), `a ${type} is its prop, not voxels`);
      continue;
    }
    if (type === 'looseProps') {
      // loose crates or drums, not voxels: world.loose (rigid bodies, crushed by a tank: sim/tankCrush.js)
      assert.ok((world.loose ?? []).length > 0, 'loose props are loose things, not voxels');
      continue;
    }
    if (type === 'spikeStrip') {
      // a spike strip on the road: w.tyreHazards (sim/tyres.js), drawn by render/tyres.js, not voxels
      assert.equal(world.tyreHazards?.length, 1, 'a spike strip lies on the road, not voxels');
      continue;
    }
    if (type === 'treeGrowth') {
      // what a scene says grows on the tree it stands by (sim/treeDetail.js): a record, no voxels
      assert.equal(world.treeGrowth?.length, 1, 'a tree growth marker is a record, not voxels');
      continue;
    }
    if (type === 'light') {
      // a light placed in the scene (library/models/light.json): world.lights, drawn by render/sceneLights.js, not voxels
      assert.equal(world.lights?.length, 1, 'a light is a light, not voxels');
      continue;
    }
    if (type === 'portLand') {
      // (the Port city's coast, a model file of records since WP-AUDITPORT3, FEAT-488: the sea's level and the ramp's walk
      // boxes; its ground the baked terrains' and the land's heightmap, public/library/models/portLand.json)
      assert.ok(Number.isFinite(world.sea?.level), 'the coast lays its sea, not voxels');
      continue;
    }
    if (type === 'jetFlight') {
      assert.equal(world.flights.length, 1, 'a flight of jets flies (ai/flight.js), not voxels');
      continue;
    }
    if (['roadBridge', 'terminalBuilding'].includes(type)) {
      // (wider than this little world, nothing at its middle: under a bridge, inside a building)
      const big = buildScene({ world: { size: [80, 50, 80], h: 1 }, objects: [{ type, x: 40, z: 40 }] }).world;
      assert.ok(countOwned(big, 0) > 0, `${type} produced voxels`);
      continue;
    }
    assert.ok(countOwned(world, 0) > 0, `${type} produced voxels`);
  }
});

test('model parameters change the result (bigger tree = more voxels)', () => {
  const small = buildScene({ world: { size: [10, 10, 10], h: 0.1 }, objects: [{ type: 'tree', params: { height: 3, crownRadius: 1 }, x: 5, z: 5 }] });
  const big = buildScene({ world: { size: [10, 10, 10], h: 0.1 }, objects: [{ type: 'tree', params: { height: 7, crownRadius: 2.5 }, x: 5, z: 5 }] });
  assert.ok(countOwned(big.world, 0) > 2 * countOwned(small.world, 0));
});

test('rotation keeps a model roughly the same size', () => {
  const at = (rotation) => buildScene({ world: { size: [10, 4, 10], h: 0.1 }, objects: [{ type: 'car', x: 5, z: 5, rotation }] });
  const a = countOwned(at(0).world, 0);
  const b = countOwned(at(37).world, 0);
  assert.ok(Math.abs(a - b) / a < 0.2, `0°: ${a} voxels, 37°: ${b}`);
});

test('default params are complete for every model', () => {
  for (const [type, M] of Object.entries(MODELS)) {
    const p = defaultParams(type);
    for (const k of Object.keys(M.params)) assert.notEqual(p[k], undefined, `${type}.${k}`);
  }
});

test('all scenarios run without NaN and the render layers update', async () => {
  for (const [name, desc] of Object.entries(SCENARIOS)) {
    if (desc.page) continue; // a link to a page of its own (the soldier rig test)
    // (its city buildings' files read, or made in memory, first, as the page does: the Park city's are not on the disk,
    // WP-PARKS2, tools/authoring/makeCity.mjs parkcity)
    await loadCityFiles(desc);
    const sim = createSimulation(cloneScene(desc));
    const w = sim.world;
    for (let k = 0; k < 15; k++) sim.step(sim.dt);
    for (let k = 0; k < w.solidCount; k++) {
      const i = w.solids[k];
      assert.ok(Number.isFinite(w.temp[i]) && Number.isFinite(w.skin[i]), `${name}: finite temperatures`);
    }
    for (let a = 0; a < w.NA; a++) assert.ok(Number.isFinite(w.airT[a]) && Number.isFinite(w.smoke[a]), `${name}: finite air`);

    // render layers (no WebGL needed to fill the buffers)
    const scene = new THREE.Scene();
    const vox = new VoxelRenderer(scene);
    vox.setWorld(w);
    vox.update(0);
    assert.ok(vox.count > 0, `${name}: visible voxels`);
    for (let k = 0; k < vox.count * 3; k++) assert.ok(Number.isFinite(vox.glowAttr.array[k]), `${name}: finite glow`);
    vox.mode = 'thermal';
    vox.update(0);
    const flames = new FlameRenderer(scene, 2000);
    flames.setWorld(w);
    flames.update(1 / 60, 800);
    const smoke = new SmokeRenderer(scene);
    smoke.setWorld(w);
    smoke.update(800, 0.5);
    for (let k = 0; k < smoke.color.length; k++) assert.ok(Number.isFinite(smoke.color[k]), `${name}: finite smoke colour`);
    new RainRenderer(scene, 100).update(1 / 60, w, { ...sim.weather, rain: 10 });
  }
});

test('scene descriptions survive a JSON round trip', () => {
  for (const desc of Object.values(SCENARIOS)) {
    const copy = JSON.parse(JSON.stringify(desc));
    assert.deepEqual(copy, cloneScene(desc));
  }
});
