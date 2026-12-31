const house = fileModel('house');
// (models whose definition is a file: public/library/models/<model>.json, models/fileModel.js; FEAT-200 WP-MODELFILES,
// the entry models' (brazier, deck, furnishedHouse, house, mill, officeBlock, smithy, temple, villageHouse) WP-MODELFILES3)
import { fileModel, setModelRegistry } from './fileModel.js';
const catacombs = fileModel('catacombs');
// (WP-MODELFILES2, stage 2: the models that were parameter lists over baked files or layouts, and the mixed models'
// baked halves)
const FILE_MODELS = Object.fromEntries(['castle', 'castleCourt', 'cryptChapel', 'dustyAltar', 'fairground', 'frigate', 'hallway', 'riverCamp', 'seaColossus', 'causeway', 'waystone', 'shipSection', 'spaceship', 'spout', 'hoseJet', 'sluice', 'waterWheel', 'tipFrame', 'flume', 'cistern', 'weir', 'canalLock', 'culvert', 'carrierBelow', 'hqBuilding', 'barracks', 'helipad', 'guardPost', 'guardedOffice'].map((m) => [m, fileModel(m)]));
const { castle, castleCourt, cryptChapel, dustyAltar, fairground, frigate, hallway, riverCamp, seaColossus, causeway, waystone, shipSection, spaceship, spout, hoseJet, sluice, waterWheel, tipFrame, flume, cistern, weir, canalLock, culvert, carrierBelow, hqBuilding, barracks, helipad, guardPost, guardedOffice } = FILE_MODELS;
// (WP-MODELFILES4, stage 4: the placements of records, no voxels: agents, zones and drawn things; shape `records`)
const RECORD_MODELS = Object.fromEntries(['gravityZone', 'timeZone', 'weatherZone', 'windJet', 'windHose', 'waterVortex', 'teaCup', 'flowerBed', 'groundCover', 'spikeStrip', 'looseProps', 'jetFlight', 'spiderWeb', 'monkeys', 'apes', 'giantSpider', 'kraken', 'submarine', 'dragon', 'climber', 'throwPair', 'wallRunner', 'fightPair', 'actor', 'campPatrol', 'furniturePiece', 'livingRoom'].map((m) => [m, fileModel(m)]));
const { gravityZone, timeZone, weatherZone, windJet, windHose, waterVortex, teaCup, flowerBed, groundCover, spikeStrip, looseProps, jetFlight, spiderWeb, monkeys, apes, giantSpider, kraken, submarine, dragon, climber, throwPair, wallRunner, fightPair, actor, campPatrol, furniturePiece, livingRoom } = RECORD_MODELS;
// (WP-MODELFILES4B, stage 4b: the other 18 placements of records but the trees' palette: groups, men, creatures, craft, a
// camera, a light, a sitter, the objects laid from their library objects)
const RECORD_MODELS_4B = Object.fromEntries(['agentGroup', 'formation', 'squad', 'enemy', 'animal', 'dog', 'seaLife', 'cavalry', 'helicopter', 'suv', 'camera', 'light', 'portrait', 'imported', 'scannedProp', 'statue', 'groundProp'].map((m) => [m, fileModel(m)]));
const { agentGroup, formation, squad, enemy, animal, dog, seaLife, cavalry, helicopter, suv, camera, light, portrait, imported, scannedProp, statue, groundProp } = RECORD_MODELS_4B;
// (WP-MODELFILES5, stage 5: the small props and the places that laid their shapes in code; shape `shapes`, its prims what its
// hooks emit from the placement's numbers; WP-MODELFILES5B, stage 5b: the great hall, the climbing gym, the voyage, the camp
// site and the tavern, their roofs and gables cut shapes)
const SHAPE_MODELS = Object.fromEntries(['alarm', 'boulder', 'burner', 'candelabra', 'candle', 'chair', 'commandPost', 'couch', 'crate', 'deadWood', 'fence', 'floodLight', 'gasCylinder', 'grass', 'gunRest', 'hedge', 'impactLab', 'metalBar', 'phoenixPerch', 'rangeTarget', 'sideTable', 'torch', 'trainingDummy', 'wall', 'waterJet', 'window', 'windTurbine', 'woodPile', 'openSea', 'officeShell', 'volcano', 'solarPark', 'greatHall', 'climbGym', 'voyage', 'campSite', 'tavern'].map((m) => [m, fileModel(m)]));
const { alarm, boulder, burner, candelabra, candle, chair, commandPost, couch, crate, deadWood, fence, floodLight, gasCylinder, grass, gunRest, hedge, impactLab, metalBar, phoenixPerch, rangeTarget, sideTable, torch, trainingDummy, wall, waterJet, window: windowModel, windTurbine, woodPile, openSea, officeShell, volcano, solarPark, greatHall, climbGym, voyage, campSite, tavern } = SHAPE_MODELS;
// (WP-MODELFILES7, stage 7: the lands, their ground and features a land file per parameter set and voxel size, baked by
// tools/authoring/landFiles.mjs from their generators, tools/authoring/lands/; shape `land`, models/landModel.js)
const LAND_MODELS = Object.fromEntries(['island', 'campIsland', 'beach', 'seaRocks', 'wreckCoast', 'fantasyLand'].map((m) => [m, fileModel(m)]));
const { island, campIsland, beach, seaRocks, wreckCoast, fantasyLand } = LAND_MODELS;
// (FEAT-487, WP-AUDITPORT1: the carrier's flight deck an `entry` model file laid by its spots' count, the carrier a model
// file of the deck's build with its `children`: library/models/carrierDeck.json, carrier.json; models/carrier.js gone)
const carrierDeck = fileModel('carrierDeck');
const carrier = fileModel('carrier');
// (WP-MODELFILES6A, stage 6a: the vehicles (the car, the motorcycle, the jet), the port's kinds of any length and the docks;
// shape `shapes`, laid by their numbers)
const VEHICLE_MODELS = Object.fromEntries(['car', 'motorcycle', 'jet', 'docks'].map((m) => [m, fileModel(m)]));
const { car, motorcycle, jet, docks } = VEHICLE_MODELS;
const PORT_MODELS = Object.fromEntries(['containerBlock', 'containerShip', 'railWagons', 'terminalGate', 'lightMast', 'crashBarrier', 'roadBridge', 'signGantry', 'terminalBuilding'].map((m) => [m, fileModel(m)]));
import { group, place } from './composite.js';
const church = fileModel('church');
// (WP-MODELFILES6B, stage 6b: the cloth works and the washing line, the base's blast walls and roads, the railway's models,
// the city's streets, the rocket truck, the naval launcher, the tank and the boats; shape `shapes`, laid by their numbers)
const CLOTH_WORKS = Object.fromEntries(['curtain', 'banner', 'flag', 'marketStall', 'tent', 'tarpaulin', 'clothWalker'].map((m) => [m, fileModel(m)]));
const RAIL_MODELS = Object.fromEntries(['railTrack', 'railStation', 'railBridge', 'levelCrossing', 'railTrain'].map((m) => [m, fileModel(m)]));
const MODELS_6B = Object.fromEntries(['clothesline', 'blastWall', 'road', 'tank', 'rocketTruck', 'navalLauncher', 'cityStreets', 'rowBoat', 'motorBoat', 'sailBoat', 'canoe'].map((m) => [m, fileModel(m)]));
const { clothesline, blastWall, road, tank, rocketTruck, navalLauncher, cityStreets, rowBoat, motorBoat, sailBoat, canoe } = MODELS_6B;
const officeBlock = fileModel('officeBlock');
// (buildings whose files are their source: models/buildingFile.js, FEAT-200 V)
import building from './buildingFile.js';
// (FEAT-484, WP-AUDITPORT5: the veranda, greenhouse, tiled shed and garage `entry` model files of their buildings' files)
const veranda = fileModel('veranda');
const deck = fileModel('deck');
// (the drone camp: its model file over its layout file props/military/drone-camp, FEAT-485 WP-AUDITPORT2)
const droneCamp = fileModel('droneCamp');
const mill = fileModel('mill');
const rope = fileModel('rope'); // (FEAT-484, WP-AUDITPORT5: a model file of shapes; models/rope.js gone)
import cable from './cable.js';
import curve from './curve.js';
import terrain from '../world/gen/terrain/terrain.js';
const smithy = fileModel('smithy');
const temple = fileModel('temple');
// (the generators kept in code by the user's decision as thin model files, their builds named makers: models/recordModel.js, FEAT-490)
const climbRock = fileModel('climbRock');
const brazier = fileModel('brazier');
const furnishedHouse = fileModel('furnishedHouse');
const catapult = fileModel('catapult');
const vegetation = fileModel('vegetation');
// a group of the 👥 Groups library placed in a scene (ai/groups.js): one object, its members in formation
const treeGrowth = fileModel('treeGrowth'); // (FEAT-484, WP-AUDITPORT5: a model file of records; models/treeGrowth.js gone)
const greenhouse = fileModel('greenhouse');
const tiledShed = fileModel('tiledShed');
const garage = fileModel('garage');
// (FEAT-484, WP-AUDITPORT5: the signpost and the landing stage model files of shapes, the stage's boat placeRowBoat's; models/landingStage.js gone)
const signpost = fileModel('signpost');
const landingStage = fileModel('landingStage');
const villageHouse = fileModel('villageHouse');
// (FEAT-486, WP-AUDITPORT5: the village props one `entry` model file, its file named by its kind; models/villageProp.js gone)
const villageProp = fileModel('villageProp');
// (the frigate's world steps and her points her model file names, registered here where models/frigate.js did: src/vehicles/ship/register.js)
import '../vehicles/ship/register.js';
import { TREE_OBJECTS, tree } from './treeObjects.js';
const portLand = fileModel('portLand'); // (FEAT-488, WP-AUDITPORT3: the sea-only coast, a model file of records; models/portCoast.js gone)
// (FEAT-489, WP-CITYFILES3: the city building an `entry` model file over its building file, its band of floors a ctx, its portals
// and stairs emits; what it runs in code models/cityFiles.js, the city's API world/gen/city/cityFiles.js (WP-CITYFILES4); models/cityBuilding.js gone)
const cityBuilding = fileModel('cityBuilding');
// (FEAT-483, WP-AUDITPORT1: the surveillance kit model files of shapes: library/models/cctv.json, powerCabinet, serverRack,
// monitorWall, mirror; their kinds' names src/files/rules/surveillance.json; models/surveillance.js gone)
const SURVEIL_MODELS = Object.fromEntries(['cctv', 'powerCabinet', 'serverRack', 'monitorWall', 'mirror'].map((m) => [m, fileModel(m)]));

/**
 * Model registry. Every model is:
 *   {
 *     label,
 *     params: { key: { value, min?, max?, step?, options?, color?, label? } },
 *     build(params, { h, rng }) -> { prims: [...], ignite?: { p, radius, materials }, heaters?: [...] }
 *     children?(params) -> [objects]   (what a new one holds: an object of objects, models/composite.js)
 *   }
 * See voxelizer.js for the primitive shapes; models/composite.js for objects in objects.
 */
export const MODELS = { building, officeShell, officeBlock, tree, grass, car, house, candle, metalBar, woodPile, burner, fence, gasCylinder, hallway, shipSection, enemy, catacombs, dustyAltar, carrierDeck, jet, carrierBelow, island, spaceship, dragon, church, volcano, cryptChapel, statue, candelabra, clothesline, scannedProp, imported, torch, wall, crate, looseProps, groundProp, impactLab, fairground, squad, couch, sideTable, veranda, teaCup, deck, jetFlight, waterVortex, windHose, windJet, carrier, group, place, campIsland, droneCamp, solarPark, windTurbine, campPatrol, hedge, livingRoom, mill, rope, cable, curve, helicopter, terrain, rowBoat, motorBoat, sailBoat, canoe, hqBuilding, barracks, helipad, guardPost, blastWall, road, smithy, camera, light, castle, temple, spiderWeb, climbRock, suv, climber, throwPair, fightPair, wallRunner, portrait, spikeStrip, brazier, window: windowModel, weatherZone, floodLight, alarm, gravityZone, timeZone, waterJet, spout, hoseJet, sluice, waterWheel, tipFrame, weir, canalLock, culvert, flume, cistern, chair, furniturePiece, furnishedHouse, actor, catapult, tank, motorcycle, rocketTruck, navalLauncher, rangeTarget, gunRest, vegetation, boulder, flowerBed, dog, animal, phoenixPerch, seaLife, seaRocks, wreckCoast, fantasyLand, signpost, landingStage, villageHouse, villageProp, seaColossus, causeway, waystone, frigate, openSea, kraken, riverCamp, beach, voyage, campSite, tavern, cityBuilding, cityStreets, ...TREE_OBJECTS, portLand, ...PORT_MODELS, ...RAIL_MODELS, docks, groundCover, deadWood, greenhouse, tiledShed, garage, castleCourt, submarine, greatHall, climbGym, cavalry, formation, agentGroup, trainingDummy, ...CLOTH_WORKS };
// the forest's creatures (sim/giantSpider.js, sim/monkeys.js): props the simulation makes the animals of
Object.assign(MODELS, { giantSpider, monkeys, apes });
// what a scene says grows on a tree close up (sim/treeDetail.js; PLAN3 FJ)
Object.assign(MODELS, { treeGrowth });
// security cameras, their power cabinet and server, the monitor wall, mirrors (library/models/cctv.json …), a guarded office
Object.assign(MODELS, SURVEIL_MODELS, { guardedOffice });
// the command post: the headcams on its monitor wall, its own artillery (library/models/commandPost.json, render/commandWall.js, ai/artillery.js)
Object.assign(MODELS, { commandPost });
// (what a model file's `with` hook builds beside it: the catapult's brazier)
setModelRegistry(MODELS);

export function resolveParams(model, given = {}) {
  const out = {};
  for (const [k, spec] of Object.entries(model.params)) out[k] = given[k] ?? spec.value;
  return out;
}

export function defaultParams(type) {
  return resolveParams(MODELS[type], {});
}

export { hexToRgb } from './util.js';
