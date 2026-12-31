// WP-MODELFILES8 (FEAT-200, stage 8): src/models holds the models and the model machinery only; the not-models live with
// their subsystems, the tables and the kept generators' numbers in src/files/rules/ (docs/plans/history/code-to-files.md
// "Stage 8").
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { docksLayout, DOCKS_SIZE, SLIP } from '../src/world/gen/port/docksLayout.js';
import { gymLayout } from '../src/sim/climbGymLayout.js';
import { footbridgeBoxes, stationFurniture } from '../src/world/transport/rail/station.js';
import { TREE_KINDS, GROWTH } from '../src/sim/treeKinds.js';
import { VEHICLE_ZONES, VEHICLE_DIMS } from '../src/sim/vehicleZones.js';
import { HUMAN_ZONES } from '../src/sim/humanZones.js';
import TREES from '../src/files/rules/treeKinds.json' with { type: 'json' };
import DOCKS from '../src/files/rules/docksPlan.json' with { type: 'json' };
import GYM from '../src/files/rules/climbGymPlan.json' with { type: 'json' };

const ROOT = new URL('../', import.meta.url);

// what src/models may hold: the models still made in code and the machinery (the reasons: code-to-files.md stage 8; carrier and
// surveillance model files since WP-AUDITPORT1, FEAT-487 and FEAT-483; the drone camp a layout file since WP-AUDITPORT2, FEAT-485;
// the signpost, landing stage, tree growth, rope and village props model files since WP-AUDITPORT5, FEAT-484 and FEAT-486;
// the city building a model file since WP-CITYFILES3, FEAT-489: cityFiles its makers; the city's API world/gen/city/cityFiles.js since WP-CITYFILES4)
const MODELS_DIR = ['buildingFile', 'cable', 'cityFiles', 'climbRock', 'composite', 'crownForm', 'curve',
  'entryModel', 'fileModel', 'generatedFiles', 'groupExpand', 'importedObject', 'index', 'landModel', 'layoutModel',
  'meshTools', 'meshVoxels', 'modelGenerators', 'officeBlockFile', 'primFile', 'recordModel', 'shapeModel',
  'tree', 'treeFoot', 'treeObjects', 'util', 'vegetation', 'voxelizer', 'wheelDrawn'];

test('src/models holds the models and their machinery only (a new file there needs its reason)', () => {
  const now = readdirSync(new URL('src/models/', ROOT)).filter((f) => f.endsWith('.js')).map((f) => f.slice(0, -3)).sort();
  assert.deepEqual(now, [...MODELS_DIR].sort());
});

test('the not-models are where they went', () => {
  for (const p of ['src/world/gen/terrain/terrain.js', 'src/world/gen/terrain/terrainLayer.js', 'src/world/gen/building/buildingDesign.js',
    'src/world/gen/city/cityBuildingDesign.js', 'src/world/gen/port/docksLayout.js', 'src/world/transport/routes/routeNet.js',
    'src/sim/hitZones.js', 'src/sim/lightWhen.js', 'src/rig/pieceLightWorld.js', 'src/render/lightAim.js', 'src/render/climbHolds.worker.js',
    'src/people/body/teethSet.js', 'src/people/body/tongueSet.js', 'src/physics/floating/carrierLines.js', 'src/objects/modelLibrary.js',
    'src/objects/cableShapes.js', 'src/files/cableData.js', 'src/editor/cableCommands.js', 'tools/authoring/templeObject.js'])
    assert.ok(existsSync(new URL(p, ROOT)), p);
});

test('the tables are the rules files\'', () => {
  assert.equal(TREE_KINDS, TREES.kinds);
  assert.equal(GROWTH, TREES.growth);
  assert.equal(TREE_KINDS.oak.defaults.height, 8);
  assert.ok(VEHICLE_ZONES.car.some((z) => z.k === 'engine'));
  assert.deepEqual(VEHICLE_DIMS.car, [4.2, 1.45, 1.8]);
  assert.equal(HUMAN_ZONES[0].k, 'head');
});

test('the kept generators read their numbers: the docks, the gym, a station', () => {
  assert.equal(DOCKS_SIZE, DOCKS.size);
  assert.equal(SLIP, DOCKS.slip);
  const L = docksLayout();
  assert.equal(L.level, DOCKS.defaults.level);
  assert.deepEqual(L.stations.find((s) => s.id === 'sawPit').at, [30.9, DOCKS.defaults.level - DOCKS.pit.depth, -12.6]);
  assert.deepEqual(docksLayout({ shipX: 30 }).captain.at, [30 + 5.1, DOCKS.defaults.level, -2.7]);
  const G = gymLayout();
  assert.equal(G.tables.length, GYM.layout.tables['@each'].bx.length * GYM.layout.tables['@each'].bz.length);
  assert.equal(G.benches.length, 22);
  assert.equal(G.sign.text, GYM.name);
  assert.deepEqual(G.nodes.lobby, [14 - GYM.size.W / 2, 0, +(GYM.size.D - 6.5 - GYM.size.D / 2).toFixed(3)]);
  const plan = { footbridge: 0, stairDir: 1, canopy: [-50, 40], hall: [-10, 12] };
  assert.equal(footbridgeBoxes(plan).n, 38);
  assert.ok(stationFurniture(plan).benches.length > 2);
});
