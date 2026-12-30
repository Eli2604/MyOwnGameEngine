import tree from './tree.js';
import grass from './grass.js';
import car from './car.js';
const house = fileModel('house');
import candle from './candle.js';
import metalBar from './metalBar.js';
import woodPile from './woodPile.js';
import burner from './burner.js';
import fence from './fence.js';
import gasCylinder from './gasCylinder.js';
import enemy from './enemy.js';
// (models whose definition is a file: public/library/models/<model>.json, models/fileModel.js; FEAT-200 WP-MODELFILES,
// the entry models' (brazier, deck, furnishedHouse, house, mill, officeBlock, smithy, temple, villageHouse) WP-MODELFILES3)
import { fileModel, setModelRegistry } from './fileModel.js';
const catacombs = fileModel('catacombs');
// (WP-MODELFILES2, stage 2: the models that were parameter lists over baked files or layouts, and the mixed models'
// baked halves)
const FILE_MODELS = Object.fromEntries(['castle', 'castleCourt', 'cryptChapel', 'dustyAltar', 'fairground', 'frigate', 'hallway', 'riverCamp', 'seaColossus', 'causeway', 'waystone', 'shipSection', 'spaceship', 'spout', 'hoseJet', 'sluice', 'waterWheel', 'tipFrame', 'flume', 'cistern', 'weir', 'canalLock', 'culvert', 'carrierBelow', 'hqBuilding', 'barracks', 'helipad', 'guardPost', 'guardedOffice'].map((m) => [m, fileModel(m)]));
const { castle, castleCourt, cryptChapel, dustyAltar, fairground, frigate, hallway, riverCamp, seaColossus, causeway, waystone, shipSection, spaceship, spout, hoseJet, sluice, waterWheel, tipFrame, flume, cistern, weir, canalLock, culvert, carrierBelow, hqBuilding, barracks, helipad, guardPost, guardedOffice } = FILE_MODELS;
import { carrierDeck, jet, carrier } from './carrier.js';
import { group, place } from './composite.js';
import island from './island.js';
import dragon from './dragon.js';
const church = fileModel('church');
import volcano from './volcano.js';
import statue from './statue.js';
import candelabra from './candelabra.js';
import clothesline from './clothesline.js';
import { CLOTH_WORKS } from './clothWorks.js';
import scannedProp from './scannedProp.js';
import imported from './imported.js';
import torch from './torch.js';
import wall from './wall.js';
import officeShell from './officeShell.js';
const officeBlock = fileModel('officeBlock');
import crate from './crate.js';
import squad from './squad.js';
import jetFlight from './jetFlight.js';
import couch from './couch.js';
import sideTable from './sideTable.js';
// (buildings whose files are their source: models/buildingFile.js, FEAT-200 V)
import building, { fileBuilding } from './buildingFile.js';
const veranda = fileBuilding('buildings/veranda', 'Veranda (deck, back wall, roof; open at the front)');
import teaCup from './teaCup.js';
const deck = fileModel('deck');
import waterVortex from './waterVortex.js';
import windHose from './windHose.js';
import looseProps from './looseProps.js';
import groundProp from './groundProp.js';
import impactLab from './impactLab.js';
import windJet from './windJet.js';
import campIsland from './campIsland.js';
import droneCamp from './droneCamp.js';
import solarPark from './solarPark.js';
import windTurbine from './windTurbine.js';
import campPatrol from './campPatrol.js';
import hedge from './hedge.js';
import livingRoom from './livingRoom.js';
const mill = fileModel('mill');
import rope from './rope.js';
import cable from './cable.js';
import curve from './curve.js';
import helicopter from './helicopter.js';
import terrain from './terrain.js';
import rowBoat, { motorBoat, sailBoat, canoe } from './rowBoat.js';
import { blastWall, road } from './militaryBase.js';
const smithy = fileModel('smithy');
import camera from './camera.js';
import light from './light.js';
import greatHall from './greatHall.js';
import climbGym from './climbGym.js';
const temple = fileModel('temple');
import spiderWeb from './spiderWeb.js';
import climbRock from './climbRock.js';
import suv from './suv.js';
import climber from './climber.js';
import throwPair from './throwPair.js';
import fightPair from './fightPair.js';
import wallRunner from './wallRunner.js';
const brazier = fileModel('brazier');
import windowModel from './window.js';
import weatherZone from './weatherZone.js';
import floodLight from './floodLight.js';
import alarm from './alarm.js';
import gravityZone from './gravityZone.js';
import timeZone from './timeZone.js';
import waterJet from './waterJet.js';
import chair from './chair.js';
import furniturePiece from './furniturePiece.js';
const furnishedHouse = fileModel('furnishedHouse');
import actor from './actor.js';
import portrait from './portrait.js';
const catapult = fileModel('catapult');
import tank from './tank.js';
import motorcycle from './motorcycle.js';
import vegetation from './vegetation.js';
import dog from './dog.js';
import animal from './animal.js';
import phoenixPerch from './phoenixPerch.js';
import cavalry from './cavalry.js';
import formation from './formation.js';
// a group of the 👥 Groups library placed in a scene (ai/groups.js): one object, its members in formation
import agentGroup from './agentGroup.js';
import trainingDummy from './trainingDummy.js';
import seaLife from './seaLife.js';
import seaRocks from './seaRocks.js';
import wreckCoast from './wreckCoast.js';
import boulder from './boulder.js';
import flowerBed from './flowerBed.js';
import groundCover from './groundCover.js';
import deadWood from './deadWood.js';
import treeGrowth from './treeGrowth.js';
import rocketTruck from './rocketTruck.js';
import navalLauncher from './navalLauncher.js';
import rangeTarget from './rangeTarget.js';
import gunRest from './gunRest.js';
import spikeStrip from './spikeStrip.js';
const greenhouse = fileBuilding('buildings/greenhouse', 'Greenhouse (glass on a timber frame)');
const tiledShed = fileBuilding('buildings/tiled-shed', 'Shed with a tiled roof (open front)');
const garage = fileBuilding('buildings/garage', 'Garage');
import { fantasyLand, signpost, landingStage } from './fantasyIsland.js';
import { voyage, campSite, tavern } from './voyage.js';
const villageHouse = fileModel('villageHouse');
import villageProp from './villageProp.js';
// (the frigate's world steps and her points her model file names, registered here where models/frigate.js did: src/vehicles/ship/register.js)
import '../vehicles/ship/register.js';
import docks from './docks.js';
import openSea from './openSea.js';
import kraken from './kraken.js';
import giantSpider from './giantSpider.js';
import monkeys from './monkeys.js';
import apes from './apes.js';
import submarine from './submarine.js';
import { TREE_OBJECTS } from './treeObjects.js';
import beach from './beach.js';
import { portLand } from './portCoast.js';
import { PORT_MODELS } from './port.js';
import { RAIL_MODELS } from './rail.js';
import cityBuilding from './cityBuilding.js';
import cityStreets from './cityStreets.js';
import { SURVEIL_MODELS } from './surveillance.js';
import { commandPost } from './commandPost.js';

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
// security cameras, their power cabinet and server, the monitor wall, mirrors, a guarded office (models/surveillance.js)
Object.assign(MODELS, SURVEIL_MODELS, { guardedOffice });
// the command post: the headcams on its monitor wall, its own artillery (models/commandPost.js, render/commandWall.js, ai/artillery.js)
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
