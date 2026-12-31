import { buildScene } from '../models/voxelizer.js';
import { MODELS } from '../models/index.js';
import { floorBand, cityPlanOf } from '../world/gen/city/cityFiles.js';
import { Simulation } from './simulation.js';
import { applyStoredZones } from './zoneTables.js';
import { defaultWeather, exposureOf, INSIDE_AIR, liveWeather } from './weather.js';
import { toggleDoor } from './doors.js';
import { initVacuum } from './vacuum.js';
import { updateRegions } from './oxygen.js';
import { primeWindPressure } from './airPressure.js';
import { DetailPatches } from './patches.js';
import { initSnow } from './snow.js';
import { enableRigidBodies } from '../physics/simPhysics.js';
import { seatRiders } from './mounts.js';
import { initFurniture } from './furniture.js';
import { cityLife, cityInterior } from '../world/life/life.js';
import { attachRail, LINE_PLACES } from '../world/transport/rail/trains.js';
import { setRailLine } from '../world/transport/rail/line.js';
import { attachVoyages, sceneVoyages } from '../world/transport/sea/voyages.js';
import { attachTerminal } from '../world/transport/port/terminal.js';
import { attachTravellers } from '../world/life/travellers.js';
import { attachCityRig } from '../world/gen/city/cityRig.js';
import { fireOfPlace, deploySpawn } from './sceneStarts.js';

const IGNITION_SECONDS = 40;

/**
 * Defaults for every simulation built here. rigidBodies: detached voxel chunks, knocked loose
 * things and fragments as rigid bodies (physics/simPhysics.js); off unless the app (main.js) or
 * the scene (scene.rigidBodies: true or its options) turns it on, so headless runs and the tests
 * keep the voxel-by-voxel collapse they were written for.
 */
export const SIM_OPTIONS = { rigidBodies: false };

/**
 * Build world + simulation from a scene description and start its fires.
 *
 * Fire starts come from the objects marked "burning at start" (each model
 * knows a sensible spot), unless the scene has its own `fireStarts`
 * ([{ p: [x,y,z], radius, power }], chosen by clicking in the app): those
 * replace the defaults. `sim.markers` lists every fire start and pending
 * source (e.g. a gas pipe that will burst) for display.
 */
export function createSimulation(scene, prebuilt = null) {
  // the hit zones the user made in the Rig, saved with each rig item, in place of the fixed tables (FEAT-172: sim/zoneTables.js)
  try {
    applyStoredZones();
  } catch (e) {
    console.warn('sim: the saved hit zones not applied', e);
  }
  const { scene: sc, zone, exposure, weather } = prepareScene(scene);
  scene = sc;
  // (the railway's line as this scene places it: its tracks followed in the editor before it is exported; WP-PORTROUTES)
  setRailLine(scene.railways?.portLine ?? null);
  // (a world built ahead, in the background: sim/prebuild.js, from the same description)
  const { world, ignitions, spawn } = prebuilt ?? buildScene({ ...scene, weather });
  // the wind made to keep its mass round buildings and through doorways (sim/airPressure.js): opt-in per scene
  if (scene.world?.airPressure) world.airPressure = true;
  // the place's age (a year: the 1780s docks, the Fantasy world's file): its people have no radios (ai/comms.js periodMan)
  if (Number.isFinite(scene.world?.era)) world.era = scene.world.era;
  world.friendlyFire = !!scene.friendlyFire; // (off: your rifle does not fire with one of yours in its line, ai/friendlyFire.js)
  world.dark = !!scene.view?.dark; // underground: a light where there should be none is noticed
  world.indoor = !!(scene.indoor ?? zone?.indoor) || exposure !== 'outdoor'; // no sky over it: no snow
  if (weather.snowCover > 0 || world.snowDepth0) initSnow(world, weather.snowCover, { windDir: (weather.windSpeed ?? 0) > 2 ? weather.windDir : null }); // snow lying when it starts (outdoors; a terrain's snowfields too; deeper in the wind's lee)
  const sim = new Simulation(world, weather);
  // a fine grid whose air moves slowly may take longer steps than its cells would set (the air's
  // backtrace a few cells; the solids are implicit): scene.world.maxDt (s, at most 0.2)
  if (scene.world?.maxDt > sim.dt) sim.dt = Math.min(0.2, scene.world.maxDt);
  // where the firefighter walk-through starts: chosen by the user, the scene's own, or the edge
  sim.spawn = scene.walkStart ?? spawn ?? defaultSpawn(world);
  world.doors.forEach((d, k) => d.startOpen && toggleDoor(sim, k, true));
  if (world.vacuum) initVacuum(world); // the cabin has air, space around it none
  if (world.airPressure) {
    // (solved now, while the scene loads: the doors as they start)
    updateRegions(world);
    primeWindPressure(world);
  }
  world.events.length = 0;
  // the furniture as bodies (sim/furniture.js: it turns the rigid bodies on): made before the fires
  // start, so a fire start on a sofa lights it
  const rigid = scene.rigidBodies ?? SIM_OPTIONS.rigidBodies;
  if (world.furniture?.length) {
    if (rigid) enableRigidBodies(sim, typeof rigid === 'object' ? rigid : {});
    initFurniture(sim);
  }
  sim.markers = [];
  const custom = scene.fireStarts?.length ? scene.fireStarts : null;
  const starts = scene.noFire
    ? []
    : custom
    ? custom.map((f) => ({ p: f.p, radius: f.radius ?? Math.max(0.25, world.h * 2), materials: null, power: f.power ?? defaultStartPower(world) }))
    : ignitions;
  for (const ig of starts) {
    // on a coarse grid the model's kindling may be smaller than a voxel: widen the
    // search and accept any fuel
    if (!sim.ignite(ig.p, ig.radius, ig.materials)) sim.ignite(ig.p, Math.max(ig.radius, world.h * 1.5));
    // a short-lived ignition source keeps heating the spot, like a real fire start
    const power = ig.power > 0 ? ig.power : world.h > 0.1 ? defaultStartPower(world) : 0; // coarse grids: kindling is sub-voxel
    if (power > 0) sim.addTorch(ig.p, power, IGNITION_SECONDS, Math.max(world.h, ig.radius * 0.6));
    sim.markers.push({ p: ig.p, label: custom ? 'Fire start (yours)' : 'Fire start', kind: 'start' });
  }
  sim.markers.push(walkMarker(sim));
  // the deploy point, where you are put down walking (sim/sceneStarts.js, FEAT-380)
  if (deploySpawn(scene)) sim.markers.push(deployMarker(sim, scene.deploy));
  // candles (and the like) that get a fine world of their own close up
  // a wall torch (a flame on a drawn torch, library/models/catacombs.json and others) gets its head in detail close up
  for (const ht of world.heaters) if (ht.label === 'torch' && ht.light && !ht.kind && !ht.detail) ht.detail = { type: 'torch' };
  if (world.heaters.some((ht) => ht.detail)) sim.patches = new DetailPatches(sim);
  for (const ht of world.heaters) {
    if (ht.start !== undefined) sim.markers.push({ p: ht.pos, label: `${ht.label ?? 'source'} (after ${ht.start} s)`, kind: 'pending', heater: ht });
  }
  // a city's life (src/world/life/life.js): its residents and traffic on its layout (the scene's or its place's `city`:
  // { layout, residents, cars, seed, origin? }; no origin: the layout's frame is the world's, on its ground
  // (its streets' level). A place of a world keeps it going while one is away (persist); inside one of
  // its buildings (a place of its own, zone 'city-<id>'), the people in there are the world's
  const cityDef = scene.city ?? zone?.city;
  if (cityDef?.layout) {
    const n0 = cityDef.layout.roads?.nodes?.[0]?.p ?? [0, 0];
    const origin = cityDef.origin ?? [0, spawnFloor(world, [n0[0], null, n0[1]]), 0];
    // (a city on the railway: its key in the line, for its commuters: src/world/transport/rail/trains.js)
    const zk = scene.zone ?? scene.startZone;
    const railCity = zone?.group === 'port' && LINE_PLACES.has(zk) && cityDef.layout.stations?.length ? zk : null;
    // (its buildings' plans their files', library/models/cityBuilding.json: what its people walk inside)
    cityLife(sim, cityDef.layout, { persist: !!zone, ...cityDef, origin, railCity, planOf: cityPlanOf });
  } else if (zone) {
    const zkey = scene.zone ?? scene.startZone;
    const bld = (scene.objects ?? []).find((o) => o.type === 'cityBuilding' && o.params?.floorFrom != null);
    if (/^city-/.test(zkey ?? '') && bld) {
      const P = bld.params;
      // (the band of floors built, as library/models/cityBuilding.json builds it: floorTo 0 is "its top", not floor 0)
      const [lo, hi] = floorBand(P, P.floors > 0 ? P.floors : MODELS.cityBuilding.params.floors.value);
      cityInterior(sim, zkey, { ground: spawnFloor(world, [0.5, null, 0.5]), floors: hi - lo });
    }
  }
  // the railway (src/world/transport/rail/trains.js): a world of places with a line (the Port city's) keeps its trains
  // running in every outdoor place of it (the place's own: zone.rail; else any of the Port city's group)
  const railPlace = zone?.rail ?? (zone?.group === 'port' && zone.origin && !zone.interior ? scene.zone ?? scene.startZone : null);
  if (railPlace) attachRail(sim, railPlace, zone.origin ?? [0, 0, 0]);
  // a container terminal at work (src/world/transport/port/terminal.js): the harbour's cranes and straddle carriers
  const term = scene.terminal ?? zone?.terminal;
  if (term) attachTerminal(sim, term, scene.lands);
  // an airport's travellers on the scene's flights, buses and trains (src/world/life/travellers.js, FEAT-272): the place's
  const trav = scene.travellers ?? zone?.travellers;
  if (trav && world.transit) attachTravellers(sim, trav);
  // (a city's buildings on their rig: their doors on hinges, src/world/gen/city/cityRig.js; none where there are none)
  attachCityRig(sim);
  // boats on voyages round a world of places (src/world/transport/sea/voyages.js): its service in the place that
  // runs (main.js attaches it again to each place as it is made the one that runs)
  if (scene.voyages?.length) attachVoyages(sim, sceneVoyages(scene), zone ? scene.zone ?? scene.startZone : null, zone ? zone.origin ?? null : [0, 0, 0]);
  if (rigid) enableRigidBodies(sim, typeof rigid === 'object' ? rigid : {});
  // (riders in their saddles from the start: Edit world shows the world unstepped, sim/mounts.js)
  seatRiders(sim);
  return sim;
}

/**
 * What a scene builds from: the zone to build (of a scene split into zones), its voxel size, where
 * it is (exposure) and its weather. Shared with the background builds (sim/prebuild.worker.js).
 */
export function prepareScene(scene) {
  // a scene split into zones: build the current (or starting) zone only
  if (scene.zones && !scene.world) {
    const z = scene.zones[scene.zone ?? scene.startZone ?? Object.keys(scene.zones)[0]];
    scene = { ...scene, world: z.world, objects: z.objects, view: z.view ?? scene.view, walkStart: z.walkStart, surfacePaint: z.surfacePaint, ...fireOfPlace(z, scene), deploy: z.deploy };
  }
  // the voxel size: the scene's own (each zone has its own), times a factor chosen for the
  // hardware (coarser: faster; finer: more detail, ~16x the work for half the size)
  if (scene.voxelScale && scene.voxelScale !== 1) scene = { ...scene, world: { ...scene.world, h: scene.world.h * scene.voxelScale } };
  const zone = scene.zones?.[scene.zone ?? scene.startZone];
  // (a place in another place: its portals up ('..') lead there; models/composite.js)
  if (zone?.within && !scene.within) scene = { ...scene, within: zone.within };
  // (the place's own walk-in start and the brushes painted on its surfaces, FEAT-263/264: kept in its zone. The page
  // builds the zone it runs from the whole scene, its world and objects the zone's (main.js useZone): the zone's walk-in
  // start was not taken, and one set in the catacombs was gone at the next restart)
  // (and its fire at start and deploy point, FEAT-380: sim/sceneStarts.js)
  if (zone && zone.world === scene.world) scene = { ...scene, walkStart: zone.walkStart ?? scene.walkStart, surfacePaint: zone.surfacePaint ?? scene.surfacePaint, ...fireOfPlace(zone, scene), deploy: zone.deploy };
  // where it is: outdoors the weather (the scene's, or the zone's own); indoors, underground, in a
  // sealed cabin only its own air (no wind, rain, sun, snow: sim/weather.js)
  const exposure = exposureOf(zone ?? scene);
  const own = zone ? zone.weather ?? scene.zones[zone.weatherOf]?.weather : null; // (its own, or the one it shares)
  const settings = { ...defaultWeather(), ...(exposure === 'outdoor' || !zone ? scene.weather ?? {} : INSIDE_AIR[exposure]), ...(own ?? {}) };
  const weather = liveWeather({}, settings, exposure);
  return { scene, zone, exposure, weather };
}

/** The world of a scene, built as createSimulation builds it (without the simulation). */
export function buildWorld(scene) {
  const { scene: sc, weather } = prepareScene(scene);
  return buildScene({ ...sc, weather });
}

/** No start point in the scene: at the edge of the world, halfway along, on top of whatever is there. */
export function defaultSpawn(world) {
  return { p: [world.size[0] * 0.1, null, world.size[2] / 2], yaw: 0 };
}

/** Height of the floor under a walk-in start (searching down from just above its point, or from the top). */
export function spawnFloor(world, p) {
  const h = world.h;
  const from = p[1] == null ? world.size[1] : p[1] + 1.2;
  for (let y = from; y > 0; y -= h * 0.5) {
    const i = world.voxelAt(p[0], y - h * 0.25, p[2]);
    if (i >= 0 && world.mat[i]) return Math.floor((y - h * 0.25) / h) * h + h;
  }
  return h;
}

/** The marker showing where "Walk through as a firefighter" puts you. */
export function walkMarker(sim) {
  const p = sim.spawn.p;
  return { p: [p[0], spawnFloor(sim.world, p), p[2]], label: 'Walk-in start', kind: 'walk', yaw: sim.spawn.yaw ?? 0 };
}

/** The deploy point's marker (FEAT-380): where a deploy puts you down, walking, the way you will face. */
export function deployMarker(sim, deploy) {
  const p = deploy.p;
  return { p: [p[0], spawnFloor(sim.world, p), p[2]], label: 'Deploy point', kind: 'deploy', yaw: deploy.yaw ?? 0 };
}

/** Ignition source power scaled with the voxel size (a match is not enough for a 20 cm voxel). */
export function defaultStartPower(world) {
  return Math.round(Math.min(20000, Math.max(300, 5000 * (world.h / 0.05) ** 2)));
}
