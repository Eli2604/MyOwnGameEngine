// (first: every worker and sound the page makes from here on kept, to be let go on pagehide: ui/pageLife.js)
import { installPageLife, releaseRenderer, watchGpuContext } from './ui/pageLife.js';
import { placesTransitRoutes } from './world/transport/routes/transitRoutes.js';
import { coastArchSpec } from './world/gen/port/coastBake.js';
import { loadMark, loadHas, loadReset, loadTimes, loadStart } from './ui/loadTimes.js';
import { saveFile } from './ui/saveFile.js';
import GUI from 'lil-gui';
import { MOUSE, Raycaster, Vector2, Vector3 } from 'three';
import { AGENTS } from './sim/simulation.js';
import { sculptStatus } from './operator/rig.js';
import { Walkthrough } from './player/walk.js';
import { attachRail } from './world/transport/rail/trains.js';
import { attachVoyages, sceneVoyages, resetSceneVoyages } from './world/transport/sea/voyages.js';
import { carryFrigate, shipPlaceAt } from './vehicles/ship/frigateWorld.js';
import { defaultStartPower, walkMarker, deployMarker } from './sim/createSimulation.js';
import { toggleDoor, nearestDoor, doorOfVoxel } from './sim/doors.js';
import { View } from './render/view.js';
import { openRenderer } from './render/gpuPath.js';
import { worldSetting } from './render/gpuChoice.js';
import { prepareEditorStage } from './render/stage.js';
import { setWebGPUModule } from './render/gpuAdapter.js';
// (the scenes are their files, public/examples/scenes/: opened by key here, read once each; PLAN3 HE)
import { placeOrigin, surroundingsOf, WEATHERS, pageScenes } from './files/sceneKeys.js';
import { createSimulation, SIM_OPTIONS } from './sim/createSimulation.js';
// in the app what breaks loose falls as rigid bodies (physics/simPhysics.js); ?rigid=0 for the old voxel-by-voxel fall
SIM_OPTIONS.rigidBodies = new URLSearchParams(location.search).get('rigid') !== '0';
// the editor (Play / Edit world / Rig: editor/editor.js) loaded, never imported: main.js imports nothing from editor/ (the
// user's rule; test/srcLayout.test.js). Awaited here, before anything of the page is made, as its import was (WP-EDITORSPLIT).
// A game page (<html data-game>) or ?play=1 loads none of it: Play's own scene opening, scene list and mode bar are
// ui/playShell.js's; on ?play=1 the editor is loaded when it is first asked for (openEditor below; WP-EDITORSPLIT2)
import { PlayShell, gamePage } from './ui/playShell.js';
const GAME = gamePage();
/** The editor's module, loaded (the one place main.js names it: test/srcLayout.test.js, test/gameEntry.test.js). */
const loadEditor = () => import('./editor/editor.js');
let Editor = GAME.play ? null : (await loadEditor()).Editor;
loadMark('modules'); // (every module fetched and evaluated: ui/loadTimes.js)
// (the voxels' relief atlas kept from the last load read back meanwhile: render/patterns.js)
const patternsKept = preloadPatternAtlas();
// (the 📦 objects the world draws from their files, FEAT-200: read before any scene is built, render/objectFiles.js)
await loadObjectFiles(worldObjectFiles()).catch((e) => console.warn('object files', e?.message ?? e));
// (the buildings voxelized from their files, FEAT-200 V: read before any scene is built, models/buildingFile.js)
await loadBuildingFiles().catch((e) => console.warn('building files', e?.message ?? e));
loadMark('objects');
import { MODELS, defaultParams } from './models/index.js';
import { liftPlaces, flattenObjects } from './models/composite.js';
import { defaultWeather, SEASONS, EXPOSURES, VARY, INSIDE_AIR, exposureOf, liveWeather, WeatherDrift, WATER_SETTINGS } from './sim/weather.js';
import { initSnow } from './sim/snow.js';
import { skyFolder } from './skyGui.js';
import { dayOfDate, clockAt, hhmm as hhmmOf } from './sim/sky.js';
import { PATCH } from './sim/patches.js';
import { warmWorld as benchWarmWorld, warmPatches } from './sim/benchWarm.js';
import { lod } from './render/lod.js';
import { levelOf, presetOf, AUTO_BEST, LIVE } from './render/quality.js';
import { areaBoxes, areaAt, borderCrossing, shiftPoint, carryCar, areaSchedule, areasToDrop, worldBytes, gapTo, nearSteps } from './sim/areas.js';
import { stepProjectiles } from './sim/explosions.js';
import { stepTankRounds } from './sim/tankGun.js';
import { describeCloth, clothRows } from './sim/cloth.js';
import { describeThing } from './sim/inspectThings.js';
import { vehicleOfVoxel } from './sim/inspectVehicles.js';
import { heatmapCss, legendTemps } from './render/colors.js';
import { ProxyRenderer } from './render/proxies.js';
import { PlacesOverlay, placeNear } from './render/places.js';
import { farGroup, farPlan, farRung, placeSwitch, boxGap, keptView, placeLands } from './render/farView.js';
import { carryTransit } from './world/transport/routes/carryService.js';
import { TimePane } from './ui/timePane.js';
import { CLOCK_RULES, clockSeconds, clockSpeed, setClockSpeed, setClockTo, lifeClock } from './sim/clockControl.js';
import { comingDepartures, departureJump, tripVehicle } from './world/transport/routes/departures.js';
import { PlaceScenery } from './render/scenery.js';
import { Prebuild } from './sim/prebuild.js';
import { BakeStore } from './sim/bake.js';
import { walkStartFromHit, setWalkStart, walkStartMessage } from './sim/walkStart.js';
import { fireStartFromHit, setFireStart, setNoFire, useScenarioFire, fireStateOf, fireStartMessage, deployFromHit, setDeploy, deployMessage, deployTarget, deploySpawn } from './sim/sceneStarts.js';
import { load as loadSettings, save as saveSettings, canonical, PALETTES } from './ui/settings.js';
import { setMotionSetting } from './operator/motionMatch.js';
import { setPlayerVoice } from './audio/voice.js';
import { createHelpOverlay, helpTopicFor } from './ui/helpOverlay.js';
import { viewModeOf } from './player/view/viewMode.js';
import { seedSim, setRandomState } from './sim/rng.js';
import { saveSnapshot, restoreGraph, readMeta, gunzip } from './sim/snapshot.js';
import { openSaveStore, slotLabel } from './ui/saveStore.js';
import { t, setLang, getLang } from './ui/i18n.js';
import { LoadingScreen } from './ui/loading.js';
import { Subtitles } from './ui/subtitles.js';
import { RouteMinimap } from './ui/routeMinimap.js';
import { ProfilerView } from './ui/profiler.js';
import { lap, frame as profFrame } from './sim/profile.js';
import { bakePBR } from './render/pbr.js';
import { preloadPatternAtlas } from './render/patterns.js';
import { sceneStatus } from './render/sceneReady.js';
import { shaderStatsReport } from './render/shaderStats.js';
import { pageQuery, parseBench } from './render/lookBench.js';
import { runBench } from './ui/lookBench.js';
import { InputLayer } from './ui/input.js';
import { GameMenu } from './ui/gameMenu.js';
import { StoryRunner } from './story/runner.js';
import { LogicRunner } from './logic/logicRunner.js';
import { DialogueBox } from './story/dialogueBox.js';
import { YardTalkUI } from './story/yardTalk.js';
import { crewNear, crewConversation, applyCrewReply } from './story/crewTalk.js';
import { raiseAlarm } from './sim/alarms.js';
import { FORMATIONS } from './ai/flight.js';
import { playSnatch, playFight, AIR_EVENT_TEXT } from './ai/dragonAir.js';
import { summarizeWorld, menuRelevance } from './ui/menuRelevance.js';
import { AIR_BACKEND_MODES } from './sim/solverBackend.js';
import { sharedGpu, initGpu } from './sim/gpu/gpuContext.js';
import { interiorsNear } from './world/gen/city/cityPlace.js';
import { startRiot } from './world/life/riot.js';
import { installCustom } from './ai/customAnims.js';
import { installCrewClips, crewReady } from './render/frigateCrew.js';
import { anatReady } from './operator/clothFigure.js';
import { people } from './render/people.js';
import { FilmPlayer } from './cinema/filmPlayer.js';
import { workers } from './ui/workers.js';
/** A scene that is a film played by the intro's player (the intro, the office raid, the spell hall), by its kind: cinema/films.js (PLAN3 HE). */
import { isFilm, filmOf, filmEndTitle } from './cinema/films.js';
import { followShips } from './render/followShips.js';
import { warmScene } from './ui/showcaseWarm.js';
import { sceneSound } from './audio/sceneSound.js';
import { sceneKit } from './audio/ambience.js';
import { cursor } from './sim/events.js';
import { Owned } from './render/rendererSet.js';
import { loadObjectFiles, worldObjectFiles } from './render/objectFiles.js';
import { coverFilesReady } from './render/coverFigures.js';
import { loadBuildingFiles } from './models/buildingFile.js';
import { loadCityFiles, cityFilesReady, cityFiles } from './models/cityBuilding.js';
import { landsReady, loadSceneLands } from './files/landFiles.js';
import { sceneEntriesReady, loadSceneEntries } from './objects/sceneEntries.js';
import { fileShapesSettled } from './render/fileShapes.js';
import { filesPending as fileReadsPending } from './render/fileModels.js';
import { figuresPending } from './objects/figureCache.js';
import { updateTreeWinds } from './objects/treeGen.js';
import { cetaceanLooksPending } from './render/cetaceans.js';
import { notify, fail } from './ui/dialogs.js';
import { namedPlace } from './world/namedPlace.js';

// the animations made in the Rig (ai/customAnims.js): in use from the start, in the world and its saved scenes
installCustom();
// (and the frigate crew's: src/ai/crews/crewClips.js, the Rig's group 'Ship', whether or not a ship is drawn yet)
installCrewClips();
// the simulation's random stream seeded (sim/rng.js): a saved game keeps where it is, and plays on as it would have
seedSim((Math.random() * 2 ** 32) >>> 0); // (the simulation's own stream: render and audio keep the browser's Math.random, sim/rng.js)
// the loading screen (ui/loading.js): over the page from the start (index.html) till the first scene is built and its materials baked
const loading = new LoadingScreen();
/** A riot to start once the city is loaded (src/world/life/riot.js): a story's action, or ?riot=size. */
let pendingRiot = null;
const shipCam = { on: false }; // ("follow the battle": src/render/followShips.js)

const $ = (id) => document.getElementById(id);
// the renderer's path (render/gpuPath.js, FEAT-332): WebGL2 as ever, or three's WebGPURenderer behind ?gpu=webgpu or
// Graphics › Renderer (Auto, WebGPU, WebGL2), falling back to WebGL2 where there is no WebGPU. Its node materials and
// post-processing loaded only on that path (render/tslMaterials.js, render/nodePost.js). A page opened in an editor
// mode (?mode=edit, rig, …) takes the editor's own choice for the world's view instead (render/gpuChoice.js, the
// editor's ▦ View menu: WP-GPUSWITCH)
const gpuPick = worldSetting({ search: location.search, gameSetting: loadSettings().graphics.renderer });
const gpuOpen = await openRenderer($('view'), { antialias: true }, {
  setting: gpuPick.setting,
  onWebGPU: (r, W) => setWebGPUModule(W),
});
gpuOpen.owner = gpuPick.owner;
if (gpuOpen.want !== 'webgl' && gpuOpen.path !== 'webgpu') console.warn(`${gpuOpen.want === 'auto' ? 'Auto' : 'WebGPU asked for'}: WebGL2 drawn:`, gpuOpen.reason);
// the editor's stage (render/stage.js: the Rig, the Objects, the pictures) on its own path, chosen in the editor's ▦ View
// menu (WebGL2 unless chosen; ?stagegpu= for one visit): opened now, before anything draws through it
await prepareEditorStage('stage');
const gpuNodes =
  gpuOpen.path === 'webgpu'
    ? await Promise.all([import('./render/tslMaterials.js'), import('./render/nodePost.js'), import('./render/pbr.js'), import('./render/gpuPath.js')]).then(([T, P, B, G]) => ({ ...T, NodePost: P.NodePost, pbrContext: B.pbrContext, pbrContextFill: B.pbrContextFill, PBR_NAMES: B.PBR_NAMES, RULES: G.GPU_RULES }))
    : null;
// on the WebGPU path the air model's kernels run on the renderer's own device through three's node compute
// (render/tslAir.js, ENG-15 stage 3; gpuSolvers.json air.onWebGPU), not on a second device (useSolver)
const airGpu =
  gpuOpen.path === 'webgpu'
    ? await import('./render/tslAir.js').then((m) => (m.SOLVER_RULES.air.onWebGPU === 'tsl' ? m.rendererGpuContext(gpuOpen.renderer) : null))
    : null;
const view = new View($('view'), { renderer: gpuOpen.renderer, gpu: gpuOpen, nodes: gpuNodes });
view.playerMageFound = () => sim?.playerMage ?? null;
view.spellFx.meFound = () => sim?.playerMage ?? null;
view.proxies = new ProxyRenderer(view.scene);
// (for measuring from the browser's console or a test driver: the view, the simulation)
window.__fs = { view, get sim() { return sim; }, get walk() { return walk; }, get editor() { return editor; } };
view.places = new PlacesOverlay(view.scene); // a world of places: each a labelled box, zoomed out
view.places.camera = view.camera; // (its names kept apart on the screen)
view.scenery = new PlaceScenery(view.root); // the places you are not in, as they look, with level of detail
// (an indoor place's box cut out of them, the building that holds it: render/scenery.js setCut; nothing else clips)
view.renderer.localClippingEnabled = true;
const prebuild = new Prebuild(); // their worlds built ahead, in a worker (never simulated)
// the scene file's bake (sim/bake.js, editor/fileMenu.js): its places' worlds built ahead and kept;
// a place it holds as it is now starts from it (load, zoneSim), else it is built as ever
const bakes = new BakeStore();
/** The scene files (public/examples/scenes/: the index read here, each scene's file when it is opened; PLAN3 HE). */
const SCENES = pageScenes();
/** The scenes of their own in the index ({ id, title, page, movie, … }): the game menu's, the story's. */
const SCENE_LIST = await SCENES.scenes();
let lastBuild = null; // { ms, baked } (how long the world took: a capture reads it)
prebuild.onReady = () => updateProxies(true);

const state = {
  scenario: 'carrier',
  running: true,
  timeScale: 4,
  tool: 'inspect',
  toolRadius: 0.3,
  torchPower: 5000,
  torchSeconds: 30,
  waterLitres: 10,
  grenadeKg: 0.18,
  agent: 'water',
  mode: 'realistic',
  flames: true,
  smoke: true,
  steam: true,
  fireLight: true,
  section: 1,
  smokeDensity: 1,
  surfaces: 'smooth',
  smokeStyle: 'particles',
  volumeSteps: 96,
  markers: true,
  ao: true,
  torchShadows: true,
  detail: !/[?&]patches=0/.test(location.search), // fine detail close up (candles: sim/patches.js)
  voxelScale: 1, // factor on every scene's voxel size
  solver: 'auto', // where the air model runs: 'auto' (the GPU when there is WebGPU), 'cpu', 'gpu' (sim/solverBackend.js)
  patchScale: 1, // factor on the fine detail's voxel size
};

let scene = null; // editable scene description
let sim = null;
let weather = defaultWeather(); // the scene's (outdoor) weather settings; a zone may have its own
const drift = new WeatherDrift(7); // the weather changing by itself (when it is set to)
let inspected = -1;
let inspectedCloth = null; // a garment on a washing line clicked: { prop, piece } (sim/cloth.js)
let inspectedThing = null; // more than a voxel clicked (render/pick.js hit.thing: a door, a torch, the turbine, the carrier...): sim/inspectThings.js
let speed = 0;
const tank = { remaining: AGENTS.water.capacity }; // the extinguisher in your hand
let spraying = false;
let lastAim = null;
// a scene split into zones (carrier: flight deck / below deck): only the zone you
// are in is simulated; the others are built when you first go there, then frozen
let zoneSims = {};

/** Make zone `name` the scene's current world/objects/view (what the GUI edits). */
function useZone(name) {
  const zd = scene.zones[name];
  scene.zone = name;
  scene.world = zd.world;
  scene.objects = zd.objects;
  scene.view = zd.view ?? scene.view;
  for (const o of zd.objects) o.params = { ...defaultParams(o.type), ...(o.params ?? {}) };
}

/** The simulation of zone `name` (built the first time it is needed, then kept). */
function zoneSim(name) {
  if (!scene.zones) return sim;
  if (name === scene.zone) return sim;
  const zd = scene.zones[name];
  if (!zd) return null;
  if (!zoneSims[name]) {
    const desc = zoneDesc(name);
    // (the world built ahead for its scenery, if it was: sim/prebuild.js)
    zoneSims[name] = createSimulation(desc, prebuild.take(name, desc) ?? bakes.take(desc));
    // (its edges open onto the areas beside it, in its own frame, whether or not it is the one that runs:
    // what flies out of a neighbour comes on into the area you are in, PLAN3 GF)
    if (zd.origin) openEdges(zoneSims[name].world, name);
  }
  return zoneSims[name];
}

/** What zone `name` is built from (createSimulation's scene). */
function zoneDesc(name) {
  const zd = scene.zones[name];
  for (const o of zd.objects) o.params = { ...defaultParams(o.type), ...(o.params ?? {}) };
  // (and the zone as createSimulation reads it, sim/createSimulation.js prepareScene: its city's life (zone.city: its
  // residents and traffic), within, how it is exposed; without it a city walked or driven into over a border, or run as
  // a neighbour, had no residents and no traffic. Not its group or origin: the railway and the terminal are attached
  // by main.js to the place that runs, and a city entered so has no commuters; PLAN3 GF)
  // (its settings first: settingsOf fills in an indoor place's own weather (zd.weather a new object) the first
  // time; taken after it, the first description (the prebuild's want) had the bare one and every later one the
  // full one, so the world built ahead was refused at the door (prebuild.take: another signature) and the HQ
  // corridor voxelised again on the main thread as you went in)
  const weather = settingsOf(zd);
  const zone = { city: zd.city, within: zd.within, indoor: zd.indoor, interior: zd.interior, weather: zd.weather, exposure: zd.exposure, view: zd.view, objects: zd.objects, travellers: zd.travellers };
  // (a world of places with lines, the region's (FEAT-272): its lines and every place's routes in this one's frame, so
  // a train, a bus or a flight runs from a station in one place to one in another: world/transport/routes/transitRoutes.js)
  const transit = scene.transport?.lines?.length && zd.origin ? { transport: scene.transport, transitRoutes: placesTransitRoutes(scene, name) } : {};
  return { name: zd.name, world: zd.world, objects: zd.objects, weather, exposure: exposureOf(zd), indoor: zd.indoor, view: zd.view, walkStart: zd.walkStart, surfacePaint: zd.surfacePaint, fireStarts: zd.fireStarts, noFire: zd.noFire, deploy: zd.deploy, within: zd.within, zone: name, zones: { [name]: zone }, ...transit };
}

/** Where you are: the current zone, or the scene. */
function placeNow() {
  return scene.zones ? scene.zones[scene.zone] : scene;
}

/**
 * The weather settings of a zone (or of the scene): what Play and Edit world set. Outdoors the
 * scene's, unless the zone has its own (the lake island in winter); indoors, underground, in a
 * sealed cabin the place's own air (sim/weather.js).
 */
function settingsOf(zd) {
  if (!zd || zd === scene) return weather;
  if (!zd.weather && scene.zones?.[zd.weatherOf]) return settingsOf(scene.zones[zd.weatherOf]); // (a place sharing another's: the lake house's garden)
  const exp = exposureOf(zd);
  if (exp === 'outdoor' && !zd.weather) return weather;
  if (!zd.weather || !('vary' in zd.weather)) zd.weather = Object.assign(defaultWeather(), exp === 'outdoor' ? weather : INSIDE_AIR[exp], zd.weather ?? {});
  return zd.weather;
}
const settingsNow = () => settingsOf(scene?.zones ? scene.zones[scene.zone] : null);

/** The simulation's weather from the settings of where you are (in place: the sim keeps it). */
function syncWeather(applyView = true) {
  if (!sim) return;
  // (a magician's weather and time spells change these settings: ai/weatherMagic.js)
  sim.weatherSettings = settingsNow;
  sim.onWeatherChange = () => {
    liveWeather(sim.weather, settingsNow(), exposureOf(placeNow()), drift);
    view.applyWeather(sim.weather);
  };
  liveWeather(sim.weather, settingsNow(), exposureOf(placeNow()), drift);
  if (applyView) view.applyWeather(sim.weather);
}

/**
 * Make zone `name` the one that is simulated and shown (the others freeze). keepView: the
 * camera stays where it is in the world (a place of a world the camera has come close to).
 */
const zoneMarks = { last: null };
/** Run each of fns on a frame of its own, from the next one on (what can wait a frame: the panels after a crossing). */
function afterFrames(fns) {
  const q = fns.slice();
  const next = () => {
    const f = q.shift();
    if (!f) return;
    f();
    if (q.length) requestAnimationFrame(next);
  };
  requestAnimationFrame(next);
}
function activateZone(name, keepView = false, soft = false) {
  if (!scene.zones?.[name] || name === scene.zone) return sim;
  // (a story waits for it: story/story.js reach)
  sim?.world?.events?.push({ type: 'placeReached', place: name, time: sim.world.time, name });
  const from = scene.zones[scene.zone]?.origin;
  const M = (zoneMarks.last = { t0: performance.now() }); // (where a change of zone spends its time: window.fire.areas)
  const next = zoneSim(name);
  M.sim = performance.now();
  zoneSims[scene.zone] = sim; // frozen while you are away
  // (its GPU memory: sent again when it runs again; an area left over a border is the neighbour that runs near,
  // its grid kept there till it is parked (runNeighbours): sent again whole, its first step near after the crossing
  // took 50 ms more; PLAN3 GF)
  if (scene.zones[scene.zone]?.origin) airHeld.add(sim);
  else sim.airSolver.release();
  const leftName = scene.zone;
  useZone(name);
  const zd = scene.zones[name];
  const left = sim;
  sim = next;
  // (its edges open onto the areas beside it, and the one left's still, each in its own frame: areaBeyond, PLAN3 GF)
  if (left?.world) left.world.beyond = scene.zones[leftName]?.origin ? edgesOf(leftName) : null;
  openEdges(sim.world, name);
  // (the service carried over: the place taking over runs the one of the place it takes over from, moved into its
  // frame, so a train, a bus, a ferry or a flight crossing into it keeps its trip and its timing there and none is
  // doubled by its own begun from the clock: world/transport/routes/carryService.js, FEAT-272 WP-REGION2)
  if (from && zd.origin && left?.world?.transit?.svc && sim.world.transit) carryTransit(left.world, sim.world, zd.origin.map((v, k) => v - from[k]));
  // (the voyages round the world: their boats and crews put in this place, or taken out of it; the place left not
  // theirs while it runs as a neighbour: voyages.js stepVoyages)
  if (left?.world?.voyages && scene.voyages?.length) left.world.voyages = { ...left.world.voyages, idle: true };
  if (scene.voyages?.length) attachVoyages(sim, sceneVoyages(scene), name, zd.origin ?? null);
  useSolver(sim);
  syncWeather(false);
  view.dark = !!zd.view?.dark;
  view.space = !!zd.view?.space;
  view.sunDir = zd.view?.sun;
  view.weatherNow = sim.weather; // (the sun where the sky's clock puts it: sim/sky.js)
  view.groundAround = zd.view?.around ?? null;
  view.edgeLayer = zd.view?.edge ?? null; // (the land round it: render/edgeGround.js)
  view.edgeTreesSpec = zd.view?.edgeTrees ?? null; // (trees standing on it: render/edgeTrees.js)
  view.archSpec = coastArchSpec(scene); // (the Port city's coast places drawn round as their terrains are edited: WP-PORTROUTES)
  view.zoneOrigin = zd.origin ?? null;
  const cam = view.camera.position.clone();
  const target = view.controls.target.clone();
  view.viewTarget = zd.view?.target ?? null;
  M.pre = performance.now();
  view.setWorld(sim.world, zd.view?.camera, true, sim.markers);
  M.setWorld = performance.now();
  if (keepView && from && zd.origin) {
    // the same spot in the world, in the new zone's frame, looking at the same point: the camera and what it orbits
    // moved together (FEAT-318: the target was put along the view at the depth of the new place's middle, a metre
    // ahead of the camera when that middle was behind it, the region's start: the mouse then turned the view
    // about the camera, zoomed by centimetres and panned by millimetres)
    const K = keptView(cam.toArray(), target.toArray(), from, zd.origin);
    view.camera.position.fromArray(K.camera);
    view.controls.target.fromArray(K.target);
    view.controls.update();
  }
  fitPlaces();
  if (zd.timeScale) {
    state.timeScale = zd.timeScale;
    gui.controllersRecursive().forEach((c) => c.updateDisplay());
  }
  view.markers.visible = state.markers;
  view.applyWeather(sim.weather);
  M.weather = performance.now();
  view.voxels.mode = state.mode;
  $('title').textContent = `${scene.name} – ${zd.name}`;
  // (walked into across a border: the panels made again a frame or two later, one at a time, not in the
  // frame of the crossing: PLAN3 FS)
  // (the weather's panel only if it is another weather here: the areas in the open share the scene's, and it was
  // 13 ms in a frame after the crossing; PLAN3 GF)
  if (soft) afterFrames([() => updateProxies(true), updateMenu, () => (weatherBuilt?.W !== settingsNow() || weatherBuilt.exp !== exposureOf(placeNow()) || weatherBuilt.outdoor !== menu.has('weather.outdoor') ? buildWeatherFolder() : null), buildObjectsFolder]);
  else {
    updateMenu();
    buildWeatherFolder();
    buildObjectsFolder();
  }
  M.gui = performance.now();
  updateProxies(true, soft);
  M.proxies = performance.now();
  for (const k of Object.keys(M)) if (k !== 't0') M[k] = Math.round(M[k] - M.t0);
  return sim;
}

/**
 * Riding a train (player/trainRide.js: you stand or sit in one of its cars): when the car you are
 * in runs out of the place you are in into the next one along the line (src/world/transport/rail/route.js
 * places), the world changes place with it, the train carried across (its cars' bodies the same,
 * in the new place's frame: you are where you were in it); the place ahead built in the
 * background before the train gets there.
 */
function followTrain() {
  const b = walk.onBody.b;
  const svc = sim.world.rail?.svc;
  if (!svc) return;
  const u = svc.units[b.rail.unit];
  const c = u.cars[b.rail.car];
  const R = svc.routes[u.route];
  const P = R.places.find((q) => c.x >= q.x0 && c.x < q.x1) ?? (c.x < 0 ? R.places[0] : R.places.at(-1));
  if (P && P.place !== scene.zone && scene.zones[P.place]) {
    activateZone(P.place);
    attachRail(sim, P.place, scene.zones[P.place].origin);
  }
  const ahead = R.places.find((q) => q.x0 > c.x && q.x0 - c.x < 450);
  if (ahead && scene.zones[ahead.place] && !zoneSims[ahead.place] && ahead.place !== scene.zone) wantBuilt(ahead.place, 5000);
}

/**
 * Aboard the frigate under way (player/trainRide.js: you stand on her deck body): when she sails out
 * of the place you are in into another place in the open (src/vehicles/ship/frigateWorld.js shipPlaceAt),
 * the world changes place with her as with a train (followTrain): she is carried across
 * (carryFrigate: the same ship, crew and deck body, in the new place's frame; you where you were
 * on her deck); the places she is coming up to built in the background first.
 */
function followShip() {
  const F = sim.world.frigates?.find((f) => f.body && f.body === walk.onBody.b);
  const here = scene.zones[scene.zone]?.origin;
  if (!F || !here) return;
  F.homeName ??= scene.zone;
  const s = F.ship;
  const p = [s.body.X + here[0], s.body.Y + here[1], s.body.Z + here[2]];
  const to = shipPlaceAt(scene.zones, scene.zone, p, F.homeName);
  // (into it once it is built: a place with no sea she cannot be in, she stays where she is)
  if (to !== scene.zone && (zoneSims[to] || prebuild.world(to))) {
    const next = zoneSim(to);
    if (next?.world?.sea) {
      carryFrigate(F, sim, next, scene.zones[to].origin.map((v, k) => v - here[k]));
      activateZone(to);
      return;
    }
  }
  // (the places 150 m ahead of her: built ahead)
  const v = [s.body.vx, s.body.vz];
  const ahead = [p[0] + v[0] * 20, p[2] + v[1] * 20];
  for (const [name, z] of Object.entries(scene.zones)) {
    if (name === scene.zone || zoneSims[name] || !z.origin || z.interior || z.indoor) continue;
    const cx = Math.max(z.origin[0], Math.min(ahead[0], z.origin[0] + z.world.size[0]));
    const cz = Math.max(z.origin[2], Math.min(ahead[1], z.origin[2] + z.world.size[2]));
    if (Math.hypot(cx - ahead[0], cz - ahead[1]) < 150 || name === to) wantBuilt(name, 4000);
  }
}

// ---------------------------------------------------------------------------
// The areas of a world side by side (PLAN3 FS; sim/areas.js): crossed on foot or at the wheel without a
// stop (the area you walk into made the one that runs, you and your car carried into its frame, the
// camera where it was); the neighbours near run at a lower rate; the far ones let go within the tier's
// memory (render/quality.js areas).
let areaList = null;
let areaZones = null;
const areaStats = { crossings: [], dropped: [], steps: {}, asked: new Map(), bytes: 0 };
/** The areas of the scene's zones (sim/areas.js areaBoxes), made again with the scene. */
function areasNow() {
  if (areaZones !== scene.zones) {
    areaZones = scene.zones;
    areaList = areaBoxes(scene.zones);
  }
  return areaList;
}
/** Ask for an area to be built ahead, at most once a second (prebuild.want measures its description). */
function wantArea(name, priority = 1e6) {
  const t = performance.now();
  if (t - (areaStats.asked.get(name) ?? -1e9) < 1000) return;
  areaStats.asked.set(name, t);
  wantBuilt(name, priority);
}
/**
 * What lies past the edge of the area you are in at (x, z) (its frame): { name, world, d } (d: that
 * area's origin less this one's), or null: the edge of the world, or an area not built yet (asked
 * for: the edge holds until it is). The world's w.beyond while it is the one that runs: the ground
 * (sim/ground.js), the cars' collisions (sim/cars.js hardIn) and the walk (player/walk.js blocked) go on into it.
 * from: past the edge of another area (a neighbour near, its frame: what flies out of it back into the one
 * you are in or on into a third, PLAN3 GF; nearBeyond).
 */
function areaBeyond(x, z, from = scene.zone) {
  if (!scene.zones) return null;
  const A = areasNow();
  const here = A.find((a) => a.name === from);
  if (!here) return null;
  const to = areaAt(A, [x + here.origin[0], 0, z + here.origin[2]], from);
  if (!to) return null;
  const world = to.name === scene.zone ? sim?.world : zoneSims[to.name]?.world ?? prebuild.world(to.name);
  if (!world) {
    wantArea(to.name);
    return null;
  }
  return { name: to.name, world, d: [to.origin[0] - here.origin[0], to.origin[1] - here.origin[1], to.origin[2] - here.origin[2]] };
}
/**
 * What lies at (x, z) past the edge of area `from` when it is built, else null: areaBeyond without asking for it to be
 * built (a vehicle of the service drawn in another place stands on its ground, render/transit.js; FEAT-272 WP-REGION2).
 */
function builtBeyond(x, z, from = scene.zone) {
  if (!scene.zones) return null;
  const A = areasNow();
  const here = A.find((a) => a.name === from);
  const to = here && areaAt(A, [x + here.origin[0], 0, z + here.origin[2]], from);
  if (!to) return null;
  const world = to.name === scene.zone ? sim?.world : zoneSims[to.name]?.world ?? prebuild.world(to.name);
  return world ? { name: to.name, world, d: [to.origin[0] - here.origin[0], to.origin[1] - here.origin[1], to.origin[2] - here.origin[2]] } : null;
}
const builtFns = new Map();
/**
 * A place's world opened onto the others: its w.beyond (areaBeyond), w.beyondBuilt (builtBeyond) and w.placeLands
 * (the places' land and sea in its frame: render/farView.js placeLands; the service's vehicles in another place drawn
 * on that place's ground, render/transit.js).
 */
function openEdges(w, name) {
  w.beyond = edgesOf(name);
  let f = builtFns.get(name);
  if (!f) builtFns.set(name, (f = (x, z) => builtBeyond(x, z, name)));
  w.beyondBuilt = f;
  w.placeLands = placeLands(scene.zones, name);
}
/** Area `name`'s w.beyond (areaBeyond from it), one function per area. */
const edgeFns = new Map();
function edgesOf(name) {
  let f = edgeFns.get(name);
  if (!f) edgeFns.set(name, (f = (x, z) => areaBeyond(x, z, name)));
  return f;
}
/** Where you are (on foot or at the wheel) 3 m ahead of you, in the world's frame, or null (not walking). */
function walkerAhead() {
  const here = scene.zones?.[scene.zone]?.origin;
  if (!here || !walk.active) return null;
  const C = walk.flight?.c;
  const p = C ? [C.x, C.y, C.z] : [walk.pos.x, walk.pos.y, walk.pos.z];
  const yaw = C ? C.yaw : walk.yaw;
  // (the walk's forward is -z turned by yaw: player/walk.js; a car's +x turned by its yaw: sim/carPhysics.js)
  const v = C ? Math.hypot(C.vx, C.vz) : 0;
  const f = C ? (v > 1 ? [C.vx / v, C.vz / v] : [Math.cos(yaw), -Math.sin(yaw)]) : [-Math.sin(yaw), -Math.cos(yaw)];
  return [p[0] + here[0] + 3 * f[0], p[1] + here[1], p[2] + here[2] + 3 * f[1]];
}
/** The camera in the world's frame (the area you are in's origin added), or null. */
function cameraInWorld() {
  const here = scene.zones?.[scene.zone]?.origin;
  if (!here) return null;
  const c = view.cameraLocal();
  return [c[0] + here[0], c[1] + here[1], c[2] + here[2]];
}
/**
 * Walking or driving out of the area you are in into the one beside it (once a few cm past the
 * border, sim/areas.js borderCrossing): that area becomes the one that runs (activateZone, the
 * camera kept where it is in the world), you and your car carried into its frame with your motion
 * (sim/areas.js shiftPoint, carryCar). Called every frame after the walk's step. On a train, a ship,
 * in the jet: theirs (followTrain, followShip, player/flight.js followZone).
 */
function followBorder() {
  if (!scene.zones || !walk.active || walk.onBody?.b) return;
  const F = walk.flight;
  const car = F && F.c?.isCar && F.seat >= 0 ? F.c : null;
  if (F && !car) return;
  const A = areasNow();
  const here = A.find((a) => a.name === scene.zone);
  if (!here) return;
  const lp = car ? [car.x, car.y, car.z] : [walk.pos.x, walk.pos.y, walk.pos.z];
  // (at the wheel, an area ahead not built yet: the car held back gently (player/carDrive.js holdEdge), not
  // stopped by its edge as by a wall: a car driven up to it at speed had its front stove in and its engine
  // dead there (FU's test car "took no throttle"); PLAN3 GF)
  if (car) {
    const ahead = borderCrossing(A, scene.zone, [lp[0] + car.vx * 1.5 + here.origin[0], lp[1] + here.origin[1], lp[2] + car.vz * 1.5 + here.origin[2]]);
    const hold = !!ahead && !zoneSims[ahead.to] && !prebuild.world(ahead.to);
    if (hold) wantArea(ahead.to, 1e7);
    if (hold && !car.holdEdge) walk.say?.('The road ahead is not there yet: wait a moment', 2);
    car.holdEdge = hold;
  }
  const c = borderCrossing(A, scene.zone, lp.map((v, k) => v + here.origin[k]));
  if (!c) return;
  if (!zoneSims[c.to] && !prebuild.world(c.to)) return wantArea(c.to);
  crossBorder(c, car);
}
function crossBorder(c, car) {
  const t0 = performance.now();
  const from = scene.zone;
  const left = sim;
  const next = zoneSim(c.to);
  // (your car: out of the area it leaves, its voxels with it, into the next one's list: sim/areas.js carryCar, landCarried)
  if (car) carryCar(car, left.world, next.world, c.d, (i) => left.world.clearVoxel(i), { voxels: true }); // (its voxels aboard, put down in the next once over it: PLAN3 GF)
  // (its surface as the scenery drew it in full: taken as it is, not meshed again: render/worldSurface.js adopt)
  const full = view.scenery.items.get(c.to)?.full;
  const adopted = !!(full?.surface && view.surface?.adopt(full.surface));
  activateZone(c.to, true, true);
  shiftPoint(walk.pos, c.d);
  if (walk.bodyPrev) {
    walk.bodyPrev[0] -= c.d[0];
    walk.bodyPrev[1] -= c.d[2];
  }
  if (car && walk.flight) {
    walk.flight.sim = sim;
    if (walk.flight.camPos) shiftPoint(walk.flight.camPos, c.d);
  }
  const ms = Math.round(performance.now() - t0);
  areaStats.crossings.push({ from, to: c.to, ms, car: !!car, adopted, t: Math.round(t0) });
  if (areaStats.crossings.length > 50) areaStats.crossings.shift();
}

/**
 * The neighbours near (within the tier's simNear of the camera, built) run at the tier's lower rate
 * (one step at a time, at most one area a frame, not on a frame already over: sim/areas.js nearSteps);
 * the others stay parked as they were left. Called every frame after the area you are in has stepped.
 */
const nearAcc = new Map();
let nearTurn = 0;
const airHeld = new Set(); // (areas left whose air solver keeps its GPU memory while they run near: activateZone)
function runNeighbours(dt, overloaded) {
  const A = LIVE.areas;
  if (!scene.zones || !A) return;
  flyNeighbours(dt);
  const cam = cameraInWorld();
  if (!cam) return;
  const sch = areaSchedule(areasNow(), scene.zone, cam, A);
  // (the area you are about to walk into, made one that runs (prepareNext): its first step taken on a frame of
  // its own on the way, whatever the tier's near rate; the first is the dearest, every part of it awake and its
  // lists made: 150 ms on the highway, in the frames after the crossing before; PLAN3 GF)
  const P = areaStats.prepared && zoneSims[areaStats.prepared];
  if (P && P !== sim && !P.warmed && !overloaded && state.running && performance.now() - (areaStats.crossings.at(-1)?.t ?? -1e9) > 2000) {
    P.warmed = true;
    P.tick(P.dt, { rate: 1, maxSteps: 1 });
    areaStats.steps[areaStats.prepared] = (areaStats.steps[areaStats.prepared] ?? 0) + 1;
    areaStats.warmed = (areaStats.warmed ?? 0) + 1;
    return;
  }
  prepareNext(sch, overloaded);
  for (const s of airHeld)
    if (s === sim || !Object.values(zoneSims).includes(s)) airHeld.delete(s);
    else if (!(A.simHz > 0) || !sch.get(Object.keys(zoneSims).find((n) => zoneSims[n] === s))?.run) {
      s.airSolver.release();
      airHeld.delete(s);
    }
  // (not in the 2 s after a crossing: the frames after it carry the new area's first draws; a neighbour's step,
  // 30-70 ms on the laptop, on one of them doubled it; PLAN3 GF)
  if (!(A.simHz > 0) || overloaded || !state.running || performance.now() - (areaStats.crossings.at(-1)?.t ?? -1e9) < 2000) return;
  const due = [];
  for (const [name, q] of sch) {
    const s = zoneSims[name];
    if (!s || s === sim || !q.run) {
      nearAcc.delete(name);
      continue;
    }
    const r = nearSteps(nearAcc.get(name) ?? 0, dt, q.run);
    nearAcc.set(name, r.acc);
    if (r.steps) due.push([name, s]);
  }
  if (!due.length) return;
  // (one area a frame: in turn)
  const [name, s] = due[nearTurn++ % due.length];
  s.tick(s.dt, { rate: 1, maxSteps: 1 });
  areaStats.steps[name] = (areaStats.steps[name] ?? 0) + 1;
}

/**
 * What flies on in the areas beside you (carried over the border: sim/projectiles.js carryFlying; PLAN3 FU):
 * an arrow, a grenade, a rocket, a shell that left the area you are in flies on at the full rate in the
 * area it went into, whatever that area's own rate (its projectiles and shells stepped, nothing else); an
 * area built ahead that something flew into is made one that can run (zoneSim) to take it.
 */
const inFlight = (w) => !!(w?.tankRounds?.length || w?.projectiles?.some((g) => !g.resting));
function flyNeighbours(dt) {
  if (!state.running || !(dt > 0)) return;
  for (const a of areasNow()) {
    if (a.name === scene.zone) continue;
    const s = zoneSims[a.name];
    const w = s?.world ?? prebuild.world(a.name);
    if (!inFlight(w)) continue;
    const S = s ?? zoneSim(a.name);
    if (!S?.world || S === sim) continue;
    S.world.projectiles ??= [];
    if (S.world.projectiles.length) stepProjectiles(S, dt);
    if (S.world.tankRounds?.length) stepTankRounds(S, dt);
    areaStats.flying = (areaStats.flying ?? 0) + 1;
  }
}

/**
 * The area you are about to walk into (the nearest built one within PREPARE_NEAR m): what the view makes
 * for it on the way in made ahead, a few ms a frame: the island group's heights round it
 * (render/archipelago.js prepare, pump).
 */
const PREPARE_NEAR = 40;
function prepareNext(sch, overloaded) {
  // (the one you are walking or driving up to: the nearest to you, a few metres ahead of you, not to the camera;
  // not one inside the area you are in (the smithy in the village: not crossed into from it). By the camera's
  // gap the Fantasy isle's island group was made ahead for another area than the one walked into, and made at
  // the crossing: 430-780 ms; PLAN3 GF)
  const me = walkerAhead();
  const A = areasNow();
  const here = A.find((a) => a.name === scene.zone);
  let best = null;
  for (const [name, q] of sch) {
    const a = A.find((b) => b.name === name);
    if (!a || (here && a.min[0] >= here.min[0] && a.max[0] <= here.max[0] && a.min[2] >= here.min[2] && a.max[2] <= here.max[2])) continue;
    const g = me ? gapTo(a, me) : q.gap;
    if (g < PREPARE_NEAR && (!best || g < best[2])) best = [name, q, g];
  }
  // (the areas you are near and not built yet: asked for first, and not let go as small on the screen: an
  // edge holds until the area past it is built, PLAN3 FU)
  areaStats.near = new Set();
  for (const [name, q] of sch)
    if (q.gap < PREPARE_NEAR && name !== scene.zone) {
      areaStats.near.add(name);
      // (built ahead: kept as urgently wanted while you are near it, not let go for the next one near: prebuild.touch;
      // the one you are going to first of all: AHEAD)
      const pr = name === best?.[0] ? 2e7 + 1e6 - best[2] : 1e7 - q.gap;
      if (!zoneSims[name] && !prebuild.touch(name, pr)) wantArea(name, pr);
    }
  const w = best && (zoneSims[best[0]]?.world ?? prebuild.world(best[0]));
  if (w && view.archipelago && scene.archipelago) view.archipelago.prepare(scene.archipelago, scene.zones[best[0]].origin, w);
  // (more a frame within 20 m of it: the Fantasy isle's island group is ~0.4 s of sampling, at its slow frames
  // not done by the time you are over the border at 3 ms a frame; PLAN3 GF)
  view.archipelago?.pump(overloaded ? 1 : best && best[2] < 20 ? 6 : 3);
  // (its trees and grass, its sea's mesh and depth: made ahead too, PLAN3 FU)
  if (w) areaStats.prepared = view.prepareWorld(w, scene.zones[best[0]].origin, overloaded ? 1 : 3) ? best[0] : null;
  // (once that is made, walking or driving up to it: made one that runs (createSimulation on the world built
  // ahead, a few ms), its first steps taken at the near rate before the crossing, not after it; PLAN3 GF)
  if (w && areaStats.prepared === best[0] && walk.active && !overloaded) {
    if (!zoneSims[best[0]]) zoneSim(best[0]);
    // (and the stand-in of the area you are in, for when it is the one beside you: made here, a frame later,
    // not in the crossing's; render/proxies.js prepare)
    else if (sim?.world) {
      const z = scene.zones[scene.zone];
      view.proxies.prepare({ name: scene.zone, offset: [0, 0, 0], world: sim.world, sea: sim.world.sea?.level ?? z.proxy?.sea ?? 0, hint: z.proxy, size: z.world.size, far: farOf(z) });
    }
  }
}

/**
 * The memory the built areas hold kept within the tier's (render/quality.js areas memMB): the worlds
 * built ahead get a share of it (sim/prebuild.js maxBytes); of the areas left, parked (no nearer
 * than dropFar m), the farthest let go (their simulation disposed: built again from the scene if
 * you go back, what happened there lost; their drawing freed by render/scenery.js as their world goes).
 */
function trimAreas() {
  const A = LIVE.areas;
  const cam = cameraInWorld();
  if (!A || !cam) return;
  prebuild.maxBytes = A.memMB * 1e6 * 0.6;
  const byName = new Map(areasNow().map((a) => [a.name, a]));
  const entries = [];
  for (const [name, s] of Object.entries(zoneSims)) {
    const a = byName.get(name);
    if (!a || name === scene.zone || s === sim) continue;
    const gap = gapTo(a, cam);
    entries.push({ name, gap, bytes: worldBytes(s.world), keep: gap < (A.simNear ?? 0) });
  }
  areaStats.bytes = entries.reduce((t, e) => t + e.bytes, 0);
  for (const name of areasToDrop(entries, A.memMB * 1e6 - prebuild.bytes(), A.dropFar ?? 0)) {
    zoneSims[name]?.dispose?.();
    delete zoneSims[name];
    nearAcc.delete(name);
    areaStats.dropped.push(name);
  }
}

/** Zones in the open (ship decks, islands) are placed in one sea: `origin` [x, y, z]. */
const zonesApi = {
  current: () => (scene.zones ? scene.zone : null),
  origin: (name) => (scene.zones ? scene.zones[name]?.origin ?? null : [0, 0, 0]),
  open: () =>
    scene.zones
      ? Object.entries(scene.zones).filter(([, z]) => z.origin).map(([name, z]) => ({ name, origin: z.origin, size: z.world.size, approach: z.approach ?? 0 }))
      : [{ name: null, origin: [0, 0, 0], size: sim.world.size }],
  built: (name) => !scene.zones || name === scene.zone || !!zoneSims[name],
  sim: (name) => zoneSim(name),
  activate: (name) => activateZone(name),
};

/** A place's far rung (render/farView.js farRung), made once a place; null for a place not of a far group. */
const FAR_RUNGS = new WeakMap();
function farOf(z) {
  if (!farGroup(z)) return null;
  if (!FAR_RUNGS.has(z)) FAR_RUNGS.set(z, farRung(z));
  return FAR_RUNGS.get(z);
}

/** Distant stand-ins for the other open-air zones (what you see from the jet). */
let proxyNext = 0;
function updateProxies(now = false, light = false) {
  // (about once a second, however slow the frames)
  if (!now && performance.now() < proxyNext) return;
  proxyNext = performance.now() + 1000;
  // (light: only the places' list in the new frame, in the frame of a crossing; what is to be built ahead
  // (each want measures its place's description: the city's interiors, 15-45 ms) the next frame: PLAN3 FU)
  if (!light) trimAreas(); // (the built areas within the tier's memory: PLAN3 FS)
  // Indoor places are not visible as distant scenery. Build direct children ahead so entering
  // one (for example the HQ corridor) does not synchronously voxelise it on the main thread.
  // (not a city's building insides: those near the camera are asked for below, interiorsNear; all of a city's
  // asked for here every second were each one's description made and measured again while it waited)
  if (!light)
    for (const [name, z] of Object.entries(scene.zones ?? {})) {
      if (z.within === scene.zone && z.indoor && !z.interior) wantPlace(name, 5000);
    }
  // (and the other way: opened inside one (?scenario=hallwaySprinklers: the HQ corridor), the place it is in
  // built ahead too, so its door out does not voxelise the whole camp island on the main thread, 3-5 s)
  const zd = scene.zones?.[scene.zone];
  const within = zd?.indoor ? zd.within : null;
  if (!light && within && scene.zones[within]) wantPlace(within, 5000);
  // (inside a building in the open (the HQ corridor): the place it is in drawn round it, as the places beside one
  // in the open are, placed by its box; the building that holds it cut away over its box, the sea round it.
  // Until that place is built (ahead) nothing is drawn round it: its placeholder would stand over it)
  const around = surroundNow();
  const here = zd?.origin ?? (around ? zd.box : null);
  view.scenery.setCut(around ? { min: [0, 0, 0], max: zd.world.size } : null, view.proxies);
  view.setSurround(around ? surroundGround(around, zd) : null);
  if (!here) return view.proxies.update([]);
  const list = [];
  // (a world seen from afar, the region's (render/farView.js, FEAT-318): its places built ahead only near the camera,
  // the nearest first; the others their far rung. Each place a kilometre wide was big on the screen from anywhere:
  // all twelve were built at the start, each drawn as hundreds of thousands of columns till its scenery came in)
  const plan = !light && !around && lod.cam && farGroup(zd) ? new Map(farPlan(scene.zones, scene.zone, view.cameraLocal(), { built: new Set(Object.keys(scene.zones).filter((n) => prebuild.world(n))) }).map((q) => [q.name, q])) : null;
  for (const [name, z] of Object.entries(scene.zones)) {
    if (!z.origin || name === scene.zone) continue;
    const s = zoneSims[name];
    const offset = z.origin.map((v, k) => v - here[k]);
    // (a place in the open not built yet, big enough on the screen: built ahead, the biggest first)
    const ahead = s ? null : prebuild.world(name);
    const P = plan?.get(name);
    if (P?.far) {
      if (!s && P.build) wantPlace(name, 10000 - P.gap);
      else if (!s && !areaStats.near?.has(name)) prebuild.drop(name);
    }
    // (not from inside a building: the places round it seen only through its windows stay their stand-ins)
    else if (!light && !s && !around && lod.cam && !z.indoor && exposureOf(z) === 'outdoor') {
      const [sx, sy, sz] = z.world.size;
      const px = lod.size(offset[0] + sx / 2, offset[1] + sy / 2, offset[2] + sz / 2, 0.5 * Math.hypot(sx, sz));
      if (px > 36) wantPlace(name, px); // (as it comes up to its coarse level: render/scenery.js)
      else if (!areaStats.near?.has(name)) prebuild.drop(name); // (one you are near is wanted however small it looks: prepareNext)
    }
    list.push({
      name,
      offset,
      world: s?.world ?? ahead ?? undefined,
      sea: (s?.world ?? ahead)?.sea?.level ?? z.proxy?.sea ?? 0,
      hint: z.proxy,
      size: z.world.size,
      far: farOf(z),
    });
  }
  view.proxies.update(list);
  if (light) return;
  // (a city's buildings near the camera: their insides, places of their own, built ahead so their doors open at once: src/world/gen/city/cityPlace.js)
  for (const { name, d } of interiorsNear(scene.zones, scene.zone, view.cameraLocal())) wantPlace(name, 1000 - d);
}

/**
 * Ask for a place to be built ahead (sim/prebuild.js) at `priority`, if it is not built: its description
 * (zoneDesc: its objects' params filled in; prebuild.want measures it, a JSON of all its objects) made only when it
 * is not asked for yet; asked again while it waits or is built, only its priority changes (updateProxies asks every
 * second for each place it wants). What it is built from is checked again as it is taken (prebuild.take).
 */
function wantPlace(name, priority) {
  if (zoneSims[name] || prebuild.rewant(name, priority)) return;
  wantBuilt(name, priority);
}

/**
 * A place built ahead (sim/prebuild.js) at `priority`, its description made now; and its bake, if the scene's has it, unpacked
 * meanwhile (sim/bake.js BakeStore.want: a file's bake keeps its places packed, ENG-20), so that walking into it takes it.
 */
function wantBuilt(name, priority) {
  const desc = zoneDesc(name);
  bakes.want(desc);
  return prebuild.want(name, desc, priority);
}

/**
 * Whether the place round an indoor place is drawn round it in Play too (Edit: always, zoomed out over it). Inside
 * you see it through the windows and the open door; it costs what the place drawn beside one in the open costs.
 */
const SURROUND = { play: true };
/** The place in the open drawn round the indoor place you are in (files/sceneKeys.js surroundingsOf): { name, world } or null. */
function surroundNow() {
  if (!scene?.zones) return null;
  if (editor.mode === 'play' && !SURROUND.play) return null;
  return surroundingsOf(scene.zones, scene.zone, (n) => zoneSims[n]?.world ?? prebuild.world(n));
}
/** The ground round the indoor place drawn so (render/view.js setSurround): the sea of the place round it, at its level in this one's frame. */
function surroundGround(around, zd) {
  const out = scene.zones[around.name];
  const dy = out.origin[1] - zd.box[1];
  const w = around.world;
  return w.sea ? { sea: dy + w.sea.level } : { sea: dy + w.h * 0.9, color: 0x5b5236 };
}

/**
 * A world of places (scene.places): zoomed out each place is a labelled box, close up its
 * scenery (render/places.js); in Play the camera coming close to a place makes it the one that
 * runs. Called every frame.
 */
let nearTimer = 0;
function updatePlaces(dt) {
  // (where you are in the world: the place's origin, or its schematic box: below deck, the catacombs)
  const here = scene.places && placeOrigin(scene.zones?.[scene.zone]);
  const editing = editor.mode === 'edit';
  // walking, sailing or flying in Play the world is its scenery (the stand-ins), no boxes
  if (!here || (walk.active && !editing)) {
    if (view.places.items.size) {
      view.places.update([], [0, 0, 0]);
      for (const name of Object.keys(scene.zones ?? {})) view.proxies.setVisible(name, true);
    }
    return;
  }
  view.places.editing = editing;
  const list = Object.entries(scene.zones)
    .filter(([, z]) => placeOrigin(z) && !z.interior) // (a building's inside: no place of its own in the overview)
    .map(([name, z]) => ({ name, label: z.label ?? z.name, offset: placeOrigin(z).map((v, k) => v - here[k]), size: z.world.size, active: name === scene.zone, color: z.proxy?.color, group: z.group, schematic: !z.origin, real: !!view.scenery.items.get(name)?.shows }));
  const cam = view.cameraLocal();
  const far = view.places.update(list, cam);
  for (const [name, f] of far) if (name !== scene.zone) view.proxies.setVisible(name, !f);
  // the camera come close to a neighbour (a place of the same group as the one you are in: the
  // lake house, its garden, its meadow) makes it the one that runs; in Play, not walking or
  // flying (those go by their own boats, hatches, ladders and approaches), never by itself into
  // or out of a ship, an island or orbit
  nearTimer -= dt;
  const group = scene.zones[scene.zone].group;
  // (nor while the intro movie plays: it takes its ship from place to place itself, public/examples/scenes/intro/)
  if (!group || editor.mode !== 'play' || walk.active || nearTimer > 0 || view.cinema?.kind === 'script') return;
  nearTimer = 0.4;
  const boxes = list.filter((q) => q.active || (q.group === group && !q.schematic)).map((q) => ({ name: q.name, active: q.active, min: q.offset, max: q.offset.map((v, k) => v + q.size[k]) }));
  // (the place you look at (the orbit's target), not the one the camera hangs over (FEAT-318): the region's and
  // Fantasy's start cameras stand outside their place, over or beside a neighbour, which took over at once; from
  // 90 m up every neighbour was as near as the place you were in and it changed every 0.4 s, the orbit's point
  // moved each time. A world seen from afar (render/farView.js): only with the camera near it and the place built,
  // a place built on the main thread was a second's stall)
  const farZ = farGroup(scene.zones[scene.zone]);
  const tg = view.root.worldToLocal(view.controls.target.clone());
  const near = placeNear(boxes, [tg.x, tg.y, tg.z]);
  if (!near) return;
  if (farZ) {
    const b = boxes.find((q) => q.name === near);
    const built = !!(zoneSims[near] || prebuild.world(near));
    if (!placeSwitch({ dCam: boxGap(cam, b.min, b.max.map((v, k) => v - b.min[k])), built, far: farGroup(scene.zones[near]) })) {
      if (!built) wantPlace(near, 4000);
      return;
    }
  }
  activateZone(near, true);
}

/** Go to a place of the world: it runs, the camera on it (a click on its box or in the outliner). */
function goToPlace(name) {
  if (!scene.zones?.[name]) return;
  editor.select(-1);
  if (name !== scene.zone) activateZone(name);
  const zd = scene.zones[name];
  const [sx, sy, sz] = zd.world.size;
  view.placeCamera(zd.view?.target ? new Vector3(...zd.view.target) : new Vector3(sx / 2, sy * 0.22, sz / 2), zd.view?.camera);
  view.controls.update();
  fitPlaces();
  editor.refresh();
}

/**
 * Put the player down at a place (a zone with `deploy`: the camp island's landing ground behind its
 * ridge; a scene of one place with a deploy point): it runs, and you are walking from its deploy point (set by
 * Edit world's 🪂 Deploy here, FEAT-380: sim/sceneStarts.js), else its walk-in start (its terrain's spawn, the
 * carrier's file, zone camp). Edit world's ▶ beside 🪂, the Play panel and ?deploy=<place> do it.
 */
function deploy(name = null) {
  const t = deployTarget(scene, name);
  if (!t) return;
  if (editor.mode !== 'play') editor.setMode('play'); // (walking is Play's)
  editor.select(-1);
  if (walk.active) walk.exit();
  if (t.name && t.name !== scene.zone) activateZone(t.name);
  startWalk(deploySpawn(t.host));
  walk.say(t.host.deploy.label ?? t.host.name ?? scene.name ?? '', 4);
}

/** The place whose box (or name) is under the pointer, if it is nearer than the scenery there. */
const placeRay = new Raycaster();
function placeAt(e) {
  if (!scene.places) return null;
  const rect = canvas.getBoundingClientRect();
  placeRay.setFromCamera(new Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1), view.camera);
  const hit = view.places.pick(placeRay);
  if (!hit) return null;
  const v = view.pick(e.clientX, e.clientY);
  if (v && hit.distance > 0) {
    const p = view.root.localToWorld(new Vector3(...v.point));
    if (p.distanceTo(view.camera.position) < hit.distance) return null;
  }
  return hit.name;
}

/** Room to zoom out over the whole world of places. */
function fitPlaces() {
  if (!scene.places || !scene.zones) return;
  let r = 0;
  const here = placeOrigin(scene.zones[scene.zone]) ?? [0, 0, 0];
  for (const z of Object.values(scene.zones)) {
    if (z.interior) continue;
    const o = placeOrigin(z);
    if (o) for (const c of [0, 1]) r = Math.max(r, Math.hypot(...o.map((v, k) => v + c * z.world.size[k] - here[k])));
  }
  view.controls.maxDistance = Math.max(view.controls.maxDistance, r * 3);
  // (far enough to see them all from there; not more than needed: a far plane kilometres off
  // costs depth precision close by)
  view.farBase = Math.max(view.farBase ?? 0, Math.min(r * 12, r * 3 + r + 500));
  view.camera.far = Math.max(view.camera.far, view.farBase);
  view.camera.updateProjectionMatrix();
}

/** Through a hatch / up a ladder / by boat into another zone. */
function switchZone(pt) {
  if (!scene.zones?.[pt.to]) return;
  const from = scene.zone;
  activateZone(pt.to);
  // (back the way you came: by road to the road's end, by boat to the boat, else any way back)
  const back = sim.world.portals.find((q) => q.to === from && (q.kind ?? '') === (pt.kind ?? '')) ?? sim.world.portals.find((q) => q.to === from);
  const sp = back?.arrive ?? sim.spawn ?? { p: back?.p ?? [sim.world.size[0] / 2, 0, sim.world.size[2] / 2], yaw: 0 };
  walk.arrive(sp.p, sp.yaw ?? 0);
  walk.say(scene.zones[pt.to].name, 3);
  autosave();
}

/**
 * Where the scene's air model runs (Simulation › Grid solvers): on the GPU (WebGPU compute,
 * sim/gpu/gpuAir.js) when the setting allows it and the browser has WebGPU, else the CPU. The
 * device is asked for once; until it is there (and after a device loss) the CPU runs it.
 */
function useSolver(s) {
  if (!s) return;
  // (the WebGPU path: the renderer's device, render/tslAir.js; else a device of the air's own, asked for once)
  const ctx = airGpu ?? sharedGpu();
  if (state.solver !== 'cpu' && !airGpu) initGpu(ctx);
  s.airSolver.configure(state.solver, ctx);
}

// ---------------------------------------------------------------------------
function load(desc, fresh = true) {
  // (its city buildings' files read first: a scene opened by a way that did not read them waits for them, models/cityBuilding.js)
  if (!cityFilesReady(desc)) return loadCityFiles(desc).then(() => load(desc, fresh));
  // (and its lands' files: the islands, beaches and coasts, FEAT-200 stage 7, files/landFiles.js)
  if (!landsReady({ ...desc, voxelScale: state.voxelScale })) return loadSceneLands({ ...desc, voxelScale: state.voxelScale }).then(() => load(desc, fresh));
  // (and its 📦 library objects' entries: a browser that has not kept the library built them as the missing sign till it
  // had read all of it, the Port city's park shrubs as checkered cubes; objects/sceneEntries.js, WP-PARKS2)
  if (!sceneEntriesReady(desc)) return loadSceneEntries(desc).then(() => load(desc, fresh), () => load(desc, fresh));
  // the scene before it left: every sound it started stopped and let go (audio/sceneSound.js: the
  // SoundScape, the voices over it, the radio and its speech), whatever started them
  sceneSound.leave(fresh ? 'scene left' : 'restart');
  sceneSound.begin(desc?.name ?? null);
  // (and its work in the page's workers: the meshing, the climbers' plans, the creatures' sculpts: ui/workers.js)
  workers.cancel(fresh ? 'scene left' : 'restart');
  // (the simulations it ran: its place's and the other places' kept built; let go below)
  const oldSims = new Set([sim, ...Object.values(zoneSims)]);
  zoneSims = {};
  scene = desc;
  liftPlaces(scene); // (places in objects, below deck in the carrier, as zones: models/composite.js)
  scene.voxelScale = state.voxelScale;
  prebuild.reset();
  if (scene.zones) {
    // a restart rebuilds the zone you are in; the others are built again when you go there
    zoneSims = {};
    resetSceneVoyages(scene);
    useZone(fresh ? scene.startZone ?? Object.keys(scene.zones)[0] : scene.zone);
  }
  const wanted = { ...(scene.weather ?? {}) }; // copy first: on restart this is `weather` itself
  // (a scene with life whose clock runs at no speed of its own: at real time, not the sky's default 60×; FEAT-319)
  lifeClock(wanted, scene);
  drift.clock = 0; // (the sky's clock from its start again)
  weather = Object.assign(weather, defaultWeather(), wanted);
  scene.weather = weather;
  for (const o of scene.objects) o.params = { ...defaultParams(o.type), ...(o.params ?? {}) };
  // the last simulation and its places' let go: their air's GPU buffers (sim/simulation.js dispose)
  for (const s of oldSims) s?.dispose?.();
  const tb = performance.now();
  const baked = bakes.take(scene); // (its bake, if it has one that holds this place as it is now)
  const was = fresh ? null : sim?.world; // (a restart: the place built again, its surface's meshes kept where nothing changed)
  sim = createSimulation(scene, baked);
  if (was) sim.world.rebuildOf = was; // (render/worldSurface.js carry; let go below)
  if (scene.zones) openEdges(sim.world, scene.zone); // (its edges open onto the areas beside it: areaBeyond)
  lastBuild = { ms: Math.round(performance.now() - tb), baked: !!baked, at: Date.now() };
  loadMark('world', { worldMs: lastBuild.ms });
  useSolver(sim);
  syncWeather(false);
  if (walk?.active) walk.exit();
  view.dark = !!scene.view?.dark;
  view.space = !!scene.view?.space;
  view.sunDir = scene.view?.sun;
  view.weatherNow = sim.weather; // (the sun where the sky's clock puts it: sim/sky.js)
  view.groundAround = scene.view?.around ?? null;
  view.edgeLayer = scene.view?.edge ?? null; // (the land round it: render/edgeGround.js)
  view.edgeTreesSpec = scene.view?.edgeTrees ?? null; // (trees standing on it: render/edgeTrees.js)
  view.archSpec = coastArchSpec(scene); // (the Port city's coast places drawn round as their terrains are edited: WP-PORTROUTES)
  view.zoneOrigin = scene.zones?.[scene.zone]?.origin ?? (scene.archipelago ? [0, 0, 0] : null);
  view.viewTarget = scene.view?.target ?? null;
  // ("follow the battle": the orbit camera kept on the ships at sea, src/render/followShips.js)
  if (fresh) Object.assign(shipCam, { on: scene.view?.follow === 'ships', dist: null, userT: 0 });
  view.setWorld(sim.world, scene.view?.camera, !fresh, sim.markers);
  delete sim.world.rebuildOf;
  loadMark('view');
  fitPlaces();
  updateProxies(true);
  view.markers.visible = state.markers;
  view.applyWeather(sim.weather);
  if (fresh) {
    // a new scenario brings its own view settings; a restart after an edit keeps the user's
    state.mode = scene.view?.mode ?? 'realistic';
    const ts = (scene.zones ? scene.zones[scene.zone].timeScale : null) ?? scene.timeScale;
    if (ts) state.timeScale = ts;
    state.toolRadius = Math.max(sim.world.h * 1.5, Math.min(1, Math.hypot(...sim.world.size) * 0.03));
    state.torchPower = Math.round(5000 * Math.min(4, Math.max(0.2, (sim.world.h / 0.05) ** 2)));
  }
  view.voxels.mode = state.mode;
  inspected = -1;
  inspectedCloth = null;
  inspectedThing = null;
  $('inspect').hidden = true;
  $('title').textContent = (scene.name ?? 'Custom scene') + (scene.zones ? ` – ${scene.zones[scene.zone].name}` : '');
  $('desc').textContent = scene.description ?? '';
  gui.controllersRecursive().forEach((c) => c.updateDisplay());
  updateMenu();
  buildWeatherFolder();
  buildObjectsFolder();
  updateLegend();
  deployCtl.show(!!deployTarget(scene));
}

function restart() {
  load(scene, false);
}

let restartTimer = 0;
function scheduleRestart() {
  clearTimeout(restartTimer);
  restartTimer = setTimeout(restart, 350);
}

// ---------------------------------------------------------------------------
// GUI
const gui = new GUI({ title: 'Play' });
// the HUD's route mini map (ui/routeMinimap.js): the city's roads and the routes drawn on a terrain
const minimap = new RouteMinimap();
// (the game menu's scenes: its own list, the game's; the editor lists none: PLAN3 EP)
// (the scenes of their own in the examples' index: the variants, places of a world, are opened by their keys)
const scenarioNames = Object.fromEntries(SCENE_LIST.map((e) => [e.title, e.id]));
// (the rig and the drone camp are modes of the editor: stages of their own)
const pageMode = (k) => ({ 'rig.html': 'rig', 'camp.html': 'camp' })[SCENE_LIST.find((e) => e.id === k)?.page];
// (a scene: a project opened, an example or one's own, through the Open dialog: editor/openDialog.js; no list of scenes here, PLAN3 EP)
gui.add({ open: () => editor.files.openDialog() }, 'open').name('📂 Open… (an example or a project)').show(GAME.editable); // (a game page has no editor: ui/playShell.js)
gui.add({ restart }, 'restart').name('↺ Restart scene');
gui.add({ walkIn: () => startWalk() }, 'walkIn').name('🚒 Walk through as a firefighter');
gui.add({ pick: () => setTool('walkstart') }, 'pick').name('📍 Set the walk-in start (click the scene)');
// (a world with a place to be put down in: the camp island behind its ridge)
const deployCtl = gui.add({ deploy: () => deploy() }, 'deploy').name('🪂 Deploy: the military base island, behind the ridge');

// --- fire starts: shown as markers; the "Set fire start" tool replaces them (Shift+click adds)
const fFire = gui.addFolder('Fire start');
fFire.add(state, 'markers').name('Show markers').onChange((v) => (view.markers.visible = v));
fFire.add({ reset: () => { useScenarioFire(scene); restart(); } }, 'reset').name("↺ Use the scenario's fire start");
fFire.add({ pick: () => setTool('firestart') }, 'pick').name('🔥 Choose where it starts (click the scene)');
fFire.add({ none: () => { setNoFire(scene); restart(); setTool('ignite'); } }, 'none').name('No fire at start (light it yourself)');

const fSim = gui.addFolder('Simulation');
fSim.add(state, 'running').name('Running');
fSim.add(state, 'timeScale', 0.1, 200, 0.1).name('Time scale (×)');
// (the scene's clock, its speed and its departures: the time pane, ui/timePane.js, FEAT-301; also K and its ⏱ button)
fSim.add({ time: () => timePane.toggle(true) }, 'time').name('⏱ Time pane: the clock, its speed, the departures (K)');
fSim.add({ step: () => sim.advance(1) }, 'step').name('Advance 1 s');
// the grid solvers (the air: gas temperature, flow, smoke, oxygen, the radiation field) on the
// CPU or the GPU (WebGPU); what runs them now is shown below it (sim/solverBackend.js)
const solverNow = { now: 'CPU' };
fSim.add(state, 'solver', AIR_BACKEND_MODES).name('Grid solvers (air)').onChange(() => useSolver(sim));
fSim.add(solverNow, 'now').name('Air runs on').disable().listen();
// the dragons' acts in the air (ai/dragonAir.js): a snatch and a throw, a fight between two dragons
const fDragon = gui.addFolder('Dragon').close();
fDragon.add({ snatch: () => walk.say(playSnatch(sim), 3) }, 'snatch').name('🐉 Snatch target (grab, carry, throw)');
fDragon.add({ fight: () => walk.say(playFight(sim), 3) }, 'fight').name('🐉 Dragons fight');

// The weather of where you are (the scene, or the zone you are in): what Edit world sets too. Only
// what applies there: outdoors all of it (and whether it changes by itself), indoors, underground,
// in a sealed cabin only the air.
const fW = gui.addFolder('Weather');
let wc = [];
const wNow = { here: '', now: '' };
let wNowCtl = null;
let skyCtl = null; // the sky's clock (skyGui.js)
const wUpdate = () => wc.forEach((c) => c.updateDisplay());
// weather presets: a gale with driving rain and a high sea, or a calm
const setWeather = (o) => {
  Object.assign(settingsNow(), o);
  syncWeather();
  wUpdate();
};
// the seasons: the weather of a typical day, the leaves and the grass, snow lying in winter
// (below freezing what falls is snow: sim/snow.js)
// (a season is the scene's: it is built again in it, its ground and walls at that day's
// temperature, the snow lying; a warm scene put in frost would steam all over)
function setSeason(s) {
  const p = SEASONS[s];
  if (!p) return;
  Object.assign(settingsNow(), p, { season: s });
  if (!settingsNow().seasonFollowsDate) settingsNow().day = null; // (its typical day: sim/sky.js)
  restart();
  wUpdate();
}
/** Snow lying now (m): a fresh layer over the scene (outdoors), or none. */
function setSnow(v) {
  settingsNow().snowCover = v;
  syncWeather(false);
  const w = sim.world;
  if (v > 0) initSnow(w, v);
  else if (w.snow) {
    w.snow.depth.fill(0);
    w.snow.version++;
  }
  wUpdate();
}
// ice on the ponds and the canal (sim/ice.js): it forms below freezing (slowly, as it does: the
// speed-up to watch it), bears you from ~5 cm (only just: it creaks), 10 cm safely, a dragon 30 cm
/** Ice lying now (m): on all the fresh water open to the sky. */
function setIce(v) {
  settingsNow().iceCover = v;
  syncWeather(false);
  import('./sim/ice.js').then(({ initIce }) => {
    const w = sim.world;
    w.noIce = false;
    if (!w.ice) initIce(w, v);
    else {
      for (let c = 0; c < w.ice.thick.length; c++) if (w.ice.top[c] !== -1) w.ice.thick[c] = v;
      w.ice.version++;
      if (w.snow) w.snow.seenGeom = -1;
    }
  });
  wUpdate();
}
/** What the drifting weather is doing now (a line in the folder). */
function weatherNowText() {
  const W = sim?.weather;
  if (!W) return '';
  return `${W.windSpeed.toFixed(1)} m/s → ${Math.round(W.windDir)}°, ${W.ambient.toFixed(1)} °C${W.rain > 0.05 ? `, rain ${W.rain.toFixed(1)} mm/h` : ''}`;
}

/** The folder for where you are now (a scene loaded, a zone entered). */
let weatherBuilt = null; // (what the weather's panel was last made for: activateZone)
function buildWeatherFolder() {
  weatherBuilt = { W: settingsNow(), exp: exposureOf(placeNow()), outdoor: menu.has('weather.outdoor') };
  for (const c of [...fW.controllers]) c.destroy();
  for (const c of [...fW.folders]) c.destroy();
  wc = [];
  wNowCtl = null;
  skyCtl = null;
  const W = settingsNow();
  // (a place's weather with fields left out: the defaults for them, so each has a value to show)
  for (const [k, v] of Object.entries(defaultWeather())) if (W[k] === undefined) W[k] = v;
  const exp = exposureOf(placeNow());
  wNow.here = EXPOSURES[exp];
  fW.add(wNow, 'here').name('Here').disable();
  const live = (c) => (wc.push(c), c.onChange(() => syncWeather()));
  if (!menu.has('weather.outdoor')) {
    fW.title(`Weather (none here: ${exp === 'underground' ? 'underground' : exp === 'sealed' ? 'a sealed cabin' : 'indoors'})`);
    live(fW.add(W, 'ambient', -20, 45, 0.5).name('Air temperature (°C)'));
    live(fW.add(W, 'humidity', 0, 1, 0.01).name('Relative humidity'));
    return;
  }
  fW.title('Weather');
  W.vary ??= 'fixed';
  wc.push(
    fW
      .add(W, 'vary', Object.fromEntries(Object.entries(VARY).map(([k, v]) => [v, k])))
      .name('Changes by itself')
      .onChange((v) => {
        syncWeather();
        if (wNowCtl) wNowCtl.show(v !== 'fixed');
      }),
  );
  wNow.now = weatherNowText();
  wNowCtl = fW.add(wNow, 'now').name('Now').disable().show(W.vary !== 'fixed');
  live(fW.add(W, 'ambient', -20, 45, 0.5).name('Air temperature (°C)'));
  live(fW.add(W, 'humidity', 0, 1, 0.01).name('Relative humidity'));
  live(fW.add(W, 'windSpeed', 0, 35, 0.1).name('Wind speed (m/s)'));
  live(fW.add(W, 'windDir', 0, 360, 5).name('Wind towards (°)'));
  live(fW.add(W, 'rain', 0, 50, 0.5).name('Rain / snow (mm/h of water)'));
  live(fW.add(W, 'hail', 0, 60, 0.5).name('Hail (mm/h of water)'));
  live(fW.add((W.hailSize ??= 15, W), 'hailSize', 3, 120, 1).name('Hailstones (mm: 5 pea, 45 golf ball, 65 tennis ball)'));
  live(fW.add(W, 'lightning', 0, 20, 0.5).name('Lightning (strikes a minute)'));
  live(fW.add(W, 'fog', 0, 1, 0.01).name('Fog'));
  live(fW.add(W, 'sunshine', 0, 1, 0.05).name('Sunshine (0 overcast, 1 clear)'));
  // the clouds: their cover, kind and height (sim/clouds.js: they drift with the wind, their shadows on the ground)
  live(fW.add((W.clouds ??= -1, W), 'clouds', -1, 1, 0.05).name('Cloud cover (-1: by the sunshine)'));
  live(fW.add((W.cloudKind ??= 'auto', W), 'cloudKind', ['auto', 'cumulus', 'stratus', 'storm']).name('Clouds'));
  live(fW.add((W.cloudBase ??= 0, W), 'cloudBase', 0, 3000, 50).name('Cloud base (m, 0: by kind)'));
  wc.push(
    fW.add(W, 'season', ['spring', 'summer', 'autumn', 'winter']).name('Season').onChange(setSeason),
    fW.add(W, 'snowCover', 0, 1.5, 0.05).name('Snow lying (m)').onFinishChange(setSnow),
  );
  // (ice and the water's look only where there is water open to the sky: ui/menuRelevance.js)
  if (menu.has('weather.ice')) {
    wc.push(fW.add(W, 'iceCover', 0, 0.6, 0.01).name('Ice on the water (m)').onFinishChange(setIce));
    live(fW.add(W, 'iceSpeed', 1, 2000, 1).name('Ice forms / melts faster (×)'));
  }
  live(fW.add(W, 'snowSpeed', 1, 600, 1).name('Snow builds / melts faster (×)'));
  // the water: clarity, turbidity, grease, turbulence (render/waterOptics.js)
  if (menu.has('weather.water')) for (const s of WATER_SETTINGS) live(fW.add((W[s.key] ??= defaultWeather()[s.key], W), s.key, s.min, s.max, s.step).name(s.label));
  // the date, the time of day, the sun and the moon; the clock fixed or running (sim/sky.js)
  skyCtl = skyFolder(fW, W, {
    now: () => sim?.weather,
    change: (key) => {
      if (['day', 'year', 'time', 'clock', 'timeSpeed'].includes(key)) drift.clock = 0; // (it runs from the new start)
      syncWeather();
    },
  });
  const fP = fW.addFolder('Presets').close();
  fP.add({ storm: () => setWeather({ windSpeed: 24, rain: 25, humidity: 0.97, fog: 0.15, lightning: 3 }) }, 'storm').name('Storm (gale, rain, high sea, lightning)');
  // lightning: strikes per minute (it hits what stands highest: trees, towers, masts; sets fire, splits, fells)
  if (menu.has('preset.lightning')) fP.add({ bolt: () => import('./sim/lightning.js').then(({ strike }) => strike(sim)) }, 'bolt').name('Lightning strike now');
  fP.add({ rain: () => setWeather({ ambient: 10, rain: 15, humidity: 0.9, windSpeed: 1, fog: 0, sunshine: 0.2 }) }, 'rain').name('Rain (10 °C, steady: soaks what is outside, steam off hot surfaces)');
  fP.add({ hailSmall: () => setWeather({ ambient: 14, rain: 6, hail: 20, hailSize: 8, windSpeed: 6, humidity: 0.95, sunshine: 0.1 }) }, 'hailSmall').name('Hail shower (8 mm pellets: they bounce, lie white and melt)');
  fP.add({ hailBig: () => setWeather({ ambient: 22, rain: 10, hail: 25, hailSize: 50, windSpeed: 9, humidity: 0.95, sunshine: 0.05, lightning: 2 }) }, 'hailBig').name('Hailstorm (golf balls: windows, roof tiles, leaves, cars; people run for cover)');
  fP.add({ calmHail: () => setWeather({ hail: 0 }) }, 'calmHail').name('Stop the hail');
  fP.add({ calm: () => setWeather({ windSpeed: 1.5, rain: 0, humidity: 0.5, fog: 0 }) }, 'calm').name('Calm');
  fP.add({ dryGale: () => setWeather(DRY_GALE) }, 'dryGale').name('Dry gale (12 m/s, sunny: dry sand blows, drifts in the lee)');
  fP.add({ snowfall: () => setWeather({ ambient: -4, rain: 4, windSpeed: 5, humidity: 0.92, fog: 0.12, sunshine: 0.2, snowSpeed: 30 }) }, 'snowfall').name('Snowfall (−4 °C, snowing: it builds up 30× faster)');
  fP.add({ dew: () => setWeather({ humidity: 0.99, fog: 0.2, windSpeed: 0.5, rain: 0, sunshine: 0.3 }) }, 'dew').name('Misty morning (dew point: dew, or frost below 0 °C)');
  // the sun on the snow at a few degrees above freezing: it shrinks, the ground under it wet
  fP.add({ thaw: () => setWeather({ ambient: 5, rain: 0, windSpeed: 2, humidity: 0.7, fog: 0, sunshine: 1 }) }, 'thaw').name('Thaw (+5 °C, sunny: the snow melts)');
  if (menu.has('weather.ice')) fP.add({ frost: () => (setWeather({ ambient: -12, rain: 0, windSpeed: 3, humidity: 0.75, fog: 0, sunshine: 0.6 }), setIce(0.15)) }, 'frost').name('Hard frost (−12 °C: 15 cm of ice, it bears you)');
  // a cold snap (the lake house's winter, the old Tea by the lake in winter): the lake frozen over, snow lying
  if (menu.has('preset.coldSnap')) fP.add({ lakeWinter: () => (Object.assign(settingsNow(), WEATHERS.LAKESIDE_WINTER), restart(), wUpdate()) }, 'lakeWinter').name('Cold snap (−4 °C, snow lying, the lake frozen over: it bears you)');
  if (menu.has('weather.ice')) fP.add({ freeze: () => (setWeather({ ambient: -15, rain: 0, windSpeed: 4, humidity: 0.7, fog: 0, sunshine: 0.3, iceSpeed: 600 }), setIce(0)) }, 'freeze').name('Watch it freeze (−15 °C, ice forming 600× faster)');
}

const fV = gui.addFolder('View');
fV.add(state, 'mode', { Realistic: 'realistic', 'Thermal camera': 'thermal' })
  .name('Mode')
  .onChange((v) => {
    view.voxels.mode = v;
    updateLegend();
  });
const surfacesCtl = fV.add(state, 'surfaces', { 'Cubes (voxels)': 'voxels', 'Smooth (meshed, textured)': 'smooth' })
  .name('Surfaces')
  .onChange((v) => (view.surfaceMode = v));
fV.add(state, 'smokeStyle', { 'Particles (fast)': 'particles', 'Volumetric (ray-marched)': 'volumetric' })
  .name('Smoke & flames')
  .onChange((v) => (view.smokeMode = v));
fV.add(state, 'volumeSteps', 16, 256, 8)
  .name('Volume quality (steps)')
  .onChange((v) => (view.volume.steps = v));
fV.add(state, 'flames').name('Flames').onChange((v) => (view.flames.enabled = v));
fV.add(state, 'smoke').name('Smoke').onChange((v) => (view.smoke.enabled = v));
fV.add(state, 'steam').name('Steam').onChange((v) => (view.smoke.showSteam = v));
fV.add(state, 'smokeDensity', 0.1, 3, 0.05).name('Smoke opacity').onChange((v) => (view.smoke.density = v));
fV.add(state, 'fireLight').name('Fire light').onChange((v) => (view.fireLightOn = v));
fV.add(state, 'ao').name('Ambient occlusion').onChange((v) => (view.aoOn = v));
// slow frames (no graphics card) step resolution, ambient occlusion and shadows down
// candles, torches and campfires close up in fine voxels of their own: wax and pitch that
// melt, pool and drip, logs that char and fall in
fV.add(state, 'detail').name('Fine detail close up');
// level of detail (render/lod.js): soldiers, candles and torches, trees, props, flames, the
// close-up patches, all by their size on the screen; over 1 more detail further off, under 1 less
fV.add(lod, 'bias', 0.25, 3, 0.05).name('Detail (LOD bias)');
// voxel sizes, to suit the hardware: the scene's (rebuilt), the fine detail's (patches rebuilt)
const fD = gui.addFolder('Voxel size (performance vs detail)');
// (finer than 0.75×: for the GPU, which takes the air; the solids, combustion and the rest stay
// on the CPU, so it still costs there: README › Grid solvers on the GPU)
fD.add(state, 'voxelScale', { 'Fine (0.5×: 8× the air cells; with the air on the GPU)': 0.5, 'Finer (0.75×: ~3× the work)': 0.75, 'As designed (1×)': 1, 'Coarser (1.5×: ~1/5)': 1.5, 'Coarse (2×: ~1/16)': 2 })
  .name('Scene voxels')
  .onChange(() => restart());
fD.add(state, 'patchScale', { 'Finer (0.7×)': 0.7, 'As designed (1×: candles and torches 1 cm, thin candles 5 mm, campfires 4 cm)': 1, 'Coarser (1.5×)': 1.5 })
  .name('Close-up detail voxels')
  .onChange((v) => {
    PATCH.scale = v;
    restart();
  });
fD.add(PATCH, 'maxActive', 0, 16, 1).name('Close-up objects at once');
fD.add(PATCH, 'maxFine', 0, 3, 1).name('Finest candles (half the voxels, within 1.2 m)');
fD.add(PATCH, 'torches').name('Torch heads close up (~3 candles each)');
fD.add(PATCH, 'fires').name('Campfires close up');
fD.close();
fV.add(view, 'adaptive').name('Adaptive quality').onChange((v) => !v && view.setQuality(AUTO_BEST));
fV.add(state, 'torchShadows').name('Torch & lamp shadows').onChange((v) => {
  view.torchShadows = v;
  walk.lamp.castShadow = v;
});
fV.add(state, 'section', 0.05, 1, 0.01)
  .name('Section cut (Z)')
  .onChange((v) => {
    view.voxels.cut = v;
    view.voxels.version = -1;
    view.surface.cut = v;
    view.surface.invalidate();
  });

const fT = gui.addFolder('Tools (click the model)');
const TOOLS = { 'Inspect voxel': 'inspect', 'Set fire start (click, Shift = add)': 'firestart', 'Set walk-in start (click)': 'walkstart', 'Ignite (lighter)': 'ignite', 'Fire torch (hold)': 'torch', 'Throw hand grenade': 'grenade', 'Squad: set the threat (click)': 'squadThreat', 'Open / close door': 'door', 'Remove oxygen (inert the room)': 'inert', 'Water bucket': 'water', 'Fire extinguisher (hold)': 'extinguisher' };
// (the tools that need something in the scene: its menu key, ui/menuRelevance.js)
const TOOL_NEEDS = { squadThreat: 'tool.squadThreat', door: 'tool.door' };
const toolCtl = fT.add(state, 'tool', TOOLS)
  .name('Tool')
  .onChange(() => {
    toolChanged();
  });
function toolChanged() {
  {
    updateToolHint();
    // while extinguishing, the left button sprays and the right button rotates the view
    const hold = state.tool === 'extinguisher' || state.tool === 'torch';
    view.controls.mouseButtons.LEFT = hold ? null : MOUSE.ROTATE;
    view.controls.mouseButtons.RIGHT = hold ? MOUSE.ROTATE : MOUSE.PAN;
  }
}
/** Switch tool from a button (opens the tools folder so you see which one is active). */
function setTool(t) {
  state.tool = t;
  toolCtl.updateDisplay();
  fT.open();
  toolChanged();
}
fT.add(state, 'toolRadius', 0.01, 3, 0.01).name('Radius (m)');
fT.add(state, 'torchPower', 100, 50000, 100).name('Torch power (W)');
fT.add(state, 'grenadeKg', 0.05, 2, 0.05).name('Grenade explosive (kg TNT)');
// fire teams (ai/squad.js): their AI on or off, and what it shows
const squadState = { ai: true, paths: true, radio: true };
const fSquad = gui.addFolder('Squads (fire teams)').close();
fSquad.add(squadState, 'ai').name('Squad AI').onChange((v) => { for (const s of sim?.squads ?? []) s.on = v; });
fSquad.add(squadState, 'paths').name('Show routes, trails, tags').onChange((v) => { if (view.enemies.viz) view.enemies.viz.show = v; });
fSquad.add(squadState, 'radio').name('Radio voices').onChange((v) => import('./audio/radio.js').then((r) => r.setRadioSound(v)));
fSquad.add({ rig: () => editor.setMode('rig') }, 'rig').name('🦴 Rig the soldier (animations, gear, hit zones)').show(GAME.editable);
// flights of jets (ai/flight.js): the leader's AI, what they show, and the leader's orders for the flight picked
const flightState = { ai: true, paths: false, radio: true, which: 1, formation: 'fingerFour' };
const fFlight = gui.addFolder('Jet flights (formations)').close();
const flights = () => (sim?.world?.flights ?? []).map((f) => f.ai).filter(Boolean);
const theFlight = () => flights()[Math.min(flights().length, flightState.which) - 1] ?? null;
const flightOrder = (kind, opts) => () => theFlight()?.order(kind, opts);
fFlight.add(flightState, 'ai').name('Leader AI (orders by himself)').onChange((v) => { for (const a of flights()) a.on = v; });
fFlight.add(flightState, 'paths').name('Show paths and target').onChange((v) => (view.flights.showPaths = v));
fFlight.add(flightState, 'radio').name('Radio voices').onChange((v) => (view.flights.radio = v));
fFlight.add(flightState, 'which', 1, 4, 1).name('Flight #');
fFlight.add(flightState, 'formation', Object.fromEntries(Object.entries(FORMATIONS).map(([k, l]) => [l, k]))).name('Formation').onChange((v) => theFlight()?.order('formation', { formation: v }));
for (const [k, label] of [['formUp', 'Form up'], ['flank', 'Split & flank the target'], ['engage', 'Engage the target'], ['break', 'Break (defensive)'], ['rejoin', 'Rejoin'], ['orbit', 'Orbit / hold here'], ['rtb', 'RTB (to the carrier)']])
  fFlight.add({ [k]: flightOrder(k) }, k).name('📻 ' + label);
fFlight.add({ hitLead: () => { const a = theFlight(); if (a) a.hit(a.lead, 'engines', 60); } }, 'hitLead').name('💥 Hit the leader (engine fire)');
fFlight.add({ hitWing: () => { const a = theFlight(); const m = a?.ranked()[1]; if (m) a.hit(m.i, 'wingL', 400); } }, 'hitWing').name('💥 Shoot a wing off his wingman');
fFlight.add({ rig: () => editor.setMode('rig', { kind: 'jetFlight' }) }, 'rig').name('🦴 Rig the jet flight (formations, orders, hit parts)').show(GAME.editable);
// sound: the space's reverb and echoes, the walls between (audio/roomReverb.js, audio/acoustics.js)
const soundState = { reverb: true, amount: 1, occlusion: true, space: '' };
const pageTimers = new Owned();
const fSound = gui.addFolder('Sound').close();
const setAcoustics = () => walk.sound.setAcoustics({ enabled: soundState.reverb, amount: soundState.amount, occlusion: soundState.occlusion });
fSound.add(soundState, 'reverb').name('Reverb / echoes of the space').onChange(setAcoustics);
fSound.add(soundState, 'amount', 0, 2, 0.05).name('Reverb amount').onChange(setAcoustics);
fSound.add(soundState, 'occlusion').name('Muffled through walls').onChange(setAcoustics);
fSound.add(soundState, 'space').name('Measured space').disable().listen();
// (the page's timers: stopped with the page, installPageLife's teardown below; the editor's are its own, editor.dispose)
pageTimers.every(500, () => {
  if (!fSound._closed) soundState.space = walk.sound.acousticsInfo();
});
fT.add(state, 'waterLitres', 0.1, 200, 0.1).name('Bucket water (litres)');
fT.add(state, 'agent', Object.fromEntries(Object.entries(AGENTS).map(([k, a]) => [a.label, k])))
  .name('Extinguisher')
  .onChange(() => (tank.remaining = AGENTS[state.agent].capacity));
fT.add({ refill: () => (tank.remaining = AGENTS[state.agent].capacity) }, 'refill').name('↻ Refill extinguisher');

/**
 * Only the parts of the menu that apply to where you are (ui/menuRelevance.js): the Dragon folder
 * with dragons, the jet flights with flights, the squads with soldiers or guards, the door and
 * squad tools with doors and squads; the weather folder reads `menu` as it is built. Called when a
 * scene is loaded or restarted (an edit in Edit world restarts it) and when another place runs.
 */
let menu = new Set();
function updateMenu() {
  if (!sim) return;
  menu = menuRelevance(summarizeWorld(sim.world, placeNow()));
  fDragon.show(menu.has('dragon'));
  fFlight.show(menu.has('flights'));
  fSquad.show(menu.has('squads'));
  const tools = Object.fromEntries(Object.entries(TOOLS).filter(([, t]) => !TOOL_NEEDS[t] || menu.has(TOOL_NEEDS[t])));
  toolCtl.options(tools);
  if (!Object.values(tools).includes(state.tool)) {
    state.tool = 'inspect';
    toolCtl.updateDisplay();
    toolChanged();
  }
}

// the scene's objects, the world and its weather are edited in Edit world (editor/editor.js)
const addState = { type: 'tree' };
gui.add({ edit: () => editor.setMode('edit') }, 'edit').name('✎ Edit the world (objects, size, ground)').show(GAME.editable);
function buildObjectsFolder() {
  editor?.refresh();
}

const io = {
  exportJson: () => {
    const blob = new Blob([JSON.stringify({ ...scene, weather }, null, 2)], { type: 'application/json' });
    saveFile(blob, `${(scene.name ?? 'scene').replace(/\W+/g, '-').toLowerCase()}.json`).catch((e) => toast(e.message)); // (ui/saveFile.js: a shared page's downloads too)
  },
  importJson: () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.onchange = async () => {
      try {
        const desc = JSON.parse(await input.files[0].text());
        if (!desc.world || !Array.isArray(desc.objects ?? Object.values(desc.zones ?? {})[0]?.objects)) throw new Error('Not a scene file');
        editor.open(desc);
      } catch (e) {
        fail(`Could not load scene: ${e.message}`);
      }
    };
    input.click();
  },
};
fT.close();

// ---------------------------------------------------------------------------
// HUD
function updateLegend() {
  const lg = $('legend');
  lg.hidden = state.mode !== 'thermal';
  lg.querySelector('.bar').style.background = heatmapCss();
  lg.querySelector('.ticks').innerHTML = legendTemps()
    .map((t) => `<span style="left:${t.pos * 100}%">${t.T}°</span>`)
    .join('');
}

function fmtTime(t) {
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}
function fmtPower(w) {
  if (w >= 1e6) return `${(w / 1e6).toFixed(2)} MW`;
  if (w >= 1e3) return `${(w / 1e3).toFixed(1)} kW`;
  return `${w.toFixed(0)} W`;
}
function fmtMass(kg) {
  if (kg >= 1) return `${kg.toFixed(2)} kg`;
  return `${(kg * 1000).toFixed(1)} g`;
}

let fps = 60;
let hudTimer = 0;
function updateHud(dt) {
  fps += (1 / Math.max(dt, 1e-3) - fps) * 0.05;
  hudTimer -= dt;
  if (hudTimer > 0) return;
  hudTimer = 0.25;
  const s = sim.stats;
  const w = sim.world;
  const rows = [
    ['Time', `${fmtTime(w.time)}  (${speed.toFixed(1)}× real time)`],
    ['Heat release', fmtPower(s.hrr)],
    ['Burning voxels', s.burning],
    ['Max temperature', `${s.maxT.toFixed(0)} °C`],
    ['Smoke in air', fmtMass(s.smoke)],
    ['Steam in air', fmtMass(s.steam)],
    ['Molten / water voxels', s.liquid],
    ...(w.sea ? [['Sea water coming in', s.flooding ? `${((s.flooding * w.h ** 3) / sim.dt).toFixed(2)} m³/s` : 'no']] : []),
    ...vesselRows(w),
    ...(state.tool === 'extinguisher' ? [['Extinguisher', `${AGENTS[state.agent].label}: ${tank.remaining.toFixed(1)} left${spraying ? ' (spraying)' : ''}`]] : []),
    ...eventRows(w),
    ['Voxels', `${w.solidCount.toLocaleString()} @ ${(w.h * 100).toFixed(1)} cm`],
    ['Air solver', airSolverText()],
    ['FPS', fps.toFixed(0)],
  ];
  solverNow.now = sim.airSolver.label;
  $('stats').innerHTML = rows.map(([k, v]) => `<span>${k}</span><span>${v}</span>`).join('');
  // the HUD's mini map (the city's roads, the terrain's routes), in Play only
  if (minimap) {
    const md = document.body.dataset.mode;
    if (md && md !== 'play') minimap.el.hidden = true;
    else {
      if (minimap.editor !== editor) minimap.editor = editor; // (the editor may replace Play's shell: openEditor)
      const cp = view.camera.position, tg = view.controls?.target;
      minimap.update(sim.world, { x: cp.x, z: cp.z, yaw: tg ? Math.atan2(tg.x - cp.x, tg.z - cp.z) : 0 });
    }
  }
  if (inspected >= 0 || inspectedCloth || inspectedThing) showInspect();
}

/** What runs the air (and, on the GPU, how long its step takes there and back, what it sends). */
function airSolverText() {
  const a = sim.airSolver;
  const g = a.gpu;
  const cells = `${sim.world.NA.toLocaleString()} cells`;
  if (a.active === 'gpu' && g) return `${a.label}, ${cells}: ${g.stats.roundTripMs.toFixed(1)} ms round trip, ${g.stats.uploadKB.toFixed(0)} KB up${g.stats.readKB !== undefined ? `, ${g.stats.readKB.toFixed(0)} KB back` : ''}`;
  return `${a.label}, ${cells}`;
}

const VESSEL_STATE = { sealed: 'sealed', holed: 'holed – burning jet', venting: 'venting', leaking: 'leaking (shell failed)', ruptured: 'BURST', empty: 'empty' };
function vesselRows(w) {
  return w.vessels.map((v) => {
    const label = v.name === 'cylinder' ? 'Gas cylinder' : 'Fuel tank';
    const st = v.venting ? 'relief valve venting' : VESSEL_STATE[v.state] ?? v.state;
    const p = v.state === 'sealed' && v.pressure != null ? ` ${(v.pressure / 1e5).toFixed(1)} bar (holds ${(v.strength / 1e5).toFixed(0)})` : '';
    return [label, st + p];
  });
}
const EVENT_TEXT = { radio: '(radio)', flightRadio: '(radio)', jetCrash: 'crashed and exploded', enemyDown: 'is down', explosion: 'BURST', leak: 'is leaking', reliefValve: 'relief valve opened – jet flame', split: 'split open, fuel pouring out', pipeBurst: 'BURST – gas jet burning', waterBurst: 'BURST – water pouring out', spall: 'spalled', sprinkler: 'went off', doorOpen: 'opened', doorClose: 'closed', inerted: 'flooded with inert gas', inertSystem: '', rackFire: 'electrical fault – fire', enemyFire: 'set a fire to lure you', glass: 'broke', lightSeen: 'saw a light and comes to look', foundering: 'is going down: the sea is over the deck edge', eruption: 'ERUPTS – lava is coming down', eruptionEnd: 'has calmed down', laze: 'runs into the sea – clouds of steam', shout: 'shouted: they have seen you', roar: 'roars', seized: 'seized you in its jaws', devoured: 'swallowed you', gulp: 'swallowed its prey', dragonSnap: 'snapped its jaws shut', dragonFire: 'set you alight', dragonHit: 'is mortally wounded', dragonDown: 'is down', dragonWingHurt: 'is hit in the wing: it comes down', dragonFalls: 'cannot use its wing: it falls from the sky', dragonCrash: 'crashes to the ground', dragonRam: 'rams the wall', dragonSweep: 'sweeps the wall with its tail', dragonSlam: 'comes down through it', phoenixCalls: 'calls from its cell', phoenixCry: 'calls', phoenixHurt: 'is hit', phoenixFreed: 'is out of its cell', phoenixWaits: 'waits at a closed door', phoenixBurns: 'bursts into flame', phoenixReborn: 'rises from its ashes', phoenixEscape: 'flies up the stairs', phoenixFree: 'is free: out of the catacombs', keysDropped: 'dropped his keys', quench: 'hisses into the slack tub (quenched)', weaponDone: 'finished: on display in the shop', gateBroken: 'smashed', dustRevealed: 'shows under the dust' };
Object.assign(EVENT_TEXT, AIR_EVENT_TEXT); // (a snatch, a dragon fight)
// (the last two events said, read through a cursor: sim/events.js; not every hammer blow and bellows stroke of a smithy)
const hudEvents = { w: null, last: [] };
function eventRows(w) {
  if (hudEvents.w !== w) hudEvents.w = w, hudEvents.last = [];
  for (const e of cursor(hudEvents, 'hud').read(w)) if (!e.quiet) hudEvents.last.push(e);
  if (hudEvents.last.length > 2) hudEvents.last.splice(0, hudEvents.last.length - 2);
  return hudEvents.last
    .filter((e) => w.time - e.time < 30)
    .map((e) => ['Event', `${fmtTime(e.time)} ${{ cylinder: 'gas cylinder', fuelTank: 'fuel tank', 'gas pipe': 'gas pipe', grenade: 'grenade', concrete: 'concrete', sprinkler: 'a sprinkler' }[e.name] ?? e.name} ${EVENT_TEXT[e.type] ?? e.type}${e.pressure ? ` at ${(e.pressure / 1e5).toFixed(1)} bar` : ''}`]);
}

function showInspect() {
  const d = inspected >= 0 ? sim.describe(inspected) : null;
  const el = $('inspect');
  // more than a voxel (a door, a torch, the turbine, the ship, the volcano...): the whole of it, then the voxel clicked
  const th = inspectedThing && describeThing(sim, inspectedThing);
  if (th) {
    el.hidden = false;
    // (a boat's or a car's voxel: followed in its moving body as it goes, sim/inspectVehicles.js)
    const vox = th.voxelRows ? th.voxelRows.map((r) => `<span style="color:var(--muted)">${r}</span>`) : null;
    el.innerHTML = [`<b>${th.title}</b> <span style="color:var(--muted)">(${th.sub})</span>`, ...th.rows, ...(vox ?? []), !vox && d ? `<span style="color:var(--muted)">This voxel: ${d.material}, ${d.temperature.toFixed(0)} °C, ${d.state}${d.fuel !== null ? `, fuel ${(d.fuel * 100).toFixed(0)} %` : ''}</span>` : ''].filter(Boolean).join('<br>');
    return;
  }
  // a garment on the line: the whole of it (its voxels summed), then the voxel clicked
  const cloth = inspectedCloth && describeCloth(sim.world, inspectedCloth.prop, inspectedCloth.piece);
  if (cloth) {
    const [head, ...rows] = clothRows(cloth);
    el.hidden = false;
    el.innerHTML = [`<b>${head}</b> <span style="color:var(--muted)">(Washing line)</span>`, ...rows, d ? `<span style="color:var(--muted)">This voxel: ${d.temperature.toFixed(0)} °C, ${d.state}${d.fuel !== null ? `, fuel ${(d.fuel * 100).toFixed(0)} %` : ''}</span>` : ''].filter(Boolean).join('<br>');
    return;
  }
  if (!d) {
    el.innerHTML = '<b>Gone</b> – this voxel burnt away or moved.';
    return;
  }
  const ob = d.owner >= 0 ? flattenObjects(scene.objects)[d.owner]?.node : null; // (objects in objects numbered depth first)
  const o = ob ? MODELS[ob.type]?.label ?? ob.type : 'Ground';
  el.hidden = false;
  el.innerHTML = [
    `<b>${d.material}</b> <span style="color:var(--muted)">(${o})</span>`,
    `Core temperature: ${d.temperature.toFixed(0)} °C`,
    `Surface temperature: ${d.surface.toFixed(0)} °C`,
    `State: ${d.state}`,
    d.fuel !== null ? `Fuel left: ${(d.fuel * 100).toFixed(0)} %` : '',
    `Moisture: ${(d.moisture * 100).toFixed(0)} % of dry mass`,
    d.heatRelease > 0 ? `Heat release: ${fmtPower(d.heatRelease)}` : '',
  ]
    .filter(Boolean)
    .join('<br>');
}

const HINTS = {
  inspect: 'Click a voxel to inspect it',
  ignite: 'Click to set fire to combustible material',
  torch: 'Hold the left mouse button to play a fire torch on a spot (right-drag rotates)',
  firestart: 'Click where the fire should start (Shift+click adds another); the scene restarts',
  walkstart: 'Click the floor where the walk-through should start (the ground, a deck, a floor indoors; underground the roof over the galleries puts it on their floor; a wall: at its foot); you will face the way the camera looks',
  place: 'Click where the new object should go (choose its type under Scene objects › Add object); the scene restarts',
  grenade: 'Click to throw a hand grenade at a spot (it goes off after 2.5 s)',
  squadThreat: 'Click where the threat is: the fire teams report it on the radio and advance on it',
  door: 'Click a door (or next to it) to open or close it',
  inert: 'Click inside a room to flood it with inert gas (removes the oxygen; leaks if the room is open)',
  water: 'Click to throw a bucket of water',
  extinguisher: 'Hold the left mouse button to spray where you point (right-drag rotates the view)',
};
function updateToolHint() {
  $('toolhint').textContent = HINTS[state.tool];
}

// ---------------------------------------------------------------------------
// The time pane (FEAT-301, ui/timePane.js): the scene's clock (the sky's: sim/clockControl.js), its speed, a jump to a
// time or a departure (world/transport/routes/departures.js), the departure's vehicle followed by the camera.
const timeClock = { weather: false, follow: null, name: null, placed: false, t: 0 };
const simRate = () => (walk.active ? 1 : state.timeScale);
/** The clock changed by hand: the sky, the light and the read-outs from it now. */
function clockChanged() {
  syncWeather(false);
  if (sim) view.applySky(sim.weather);
  skyCtl?.update();
}
function clockLabel(W) {
  const c = clockAt(W, drift.clock);
  const d = new Date(Date.UTC(c.year, 0, c.day));
  const day = Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) + ' ';
  const s = Math.floor((c.time * 3600) % 60);
  return `${day}${hhmmOf(c.time)}:${String(s).padStart(2, '0')}`;
}
function timeJump(t) {
  const W = settingsNow();
  drift.clock = setClockTo(W, drift.clock, t);
  clockChanged();
}
const timePane = new TimePane({
  shown: () => !!scene && (editor.mode === 'play' || editor.mode === 'edit') && !view.cinema?.active,
  clock: () => {
    const W = settingsNow();
    return { t: clockSeconds(W, drift.clock), label: clockLabel(W), speed: clockSpeed(W, simRate()), running: W.clock === 'running' };
  },
  setSpeed: (sp) => {
    drift.clock = setClockSpeed(settingsNow(), drift.clock, sp, simRate());
    timeClock.weather = true;
    clockChanged();
  },
  jumpTo: timeJump,
  departures: () => comingDepartures(sim?.world?.transit?.svc, clockSeconds(settingsNow(), drift.clock)),
  follow: (d) => {
    timeJump(departureJump(d.dep));
    Object.assign(timeClock, { follow: d.trip, name: `${d.line} ${d.time} (${d.from} → ${d.to})`, placed: false, t: 0 });
  },
  following: () => timeClock.name,
  unfollow: () => Object.assign(timeClock, { follow: null, name: null }),
});
/** Each frame: the followed vehicle kept under the camera's orbit point (the offset you orbit to kept); the read-out. */
function timeFrame(dt) {
  if ((timeClock.t -= dt) <= 0) {
    timeClock.t = 0.5;
    timePane.update();
  }
  if (!timeClock.follow || walk.active || !sim) return;
  const svc = sim.world?.transit?.svc;
  const v = tripVehicle(svc, timeClock.follow);
  if (!v) {
    // (its trip run (done, or its vehicle on to the next): following ends; before it starts: waiting for it)
    const trip = svc?.trips.find((q) => q.id === timeClock.follow);
    if (timeClock.placed || trip?.done) Object.assign(timeClock, { follow: null, name: null });
    return;
  }
  const tg = view.root.worldToLocal(view.controls.target.clone());
  const at = view.root.localToWorld(new Vector3(v.x, v.y ?? tg.y, v.z));
  if (!timeClock.placed) {
    // (the camera behind it and over it, then kept where you orbit it to)
    const C = CLOCK_RULES;
    const back = new Vector3(-Math.cos(v.heading), 0, -Math.sin(v.heading)).multiplyScalar(C.followBack);
    view.camera.position.copy(at).add(back).add(new Vector3(0, C.followHeight, 0));
    view.controls.target.copy(at);
    timeClock.placed = true;
  } else {
    const d = at.clone().sub(view.controls.target);
    view.camera.position.add(d);
    view.controls.target.add(d);
  }
  view.controls.update();
}

// ---------------------------------------------------------------------------
// Pointer tools (a click without dragging, so orbiting still works)
let down = null;
const canvas = $('view');
canvas.addEventListener('pointerdown', (e) => {
  if (walk.active) return; // the walk-through handles its own input
  if (e.button === 0) down = [e.clientX, e.clientY];
  if (e.button === 0 && state.tool === 'extinguisher') {
    spraying = true;
    aim(e);
  }
  if (e.button === 0 && state.tool === 'torch') {
    torching = true;
    aimTorch(e);
  }
});
canvas.addEventListener('pointermove', (e) => {
  if (spraying) aim(e);
  if (torching) aimTorch(e);
});
let torching = false;
let torchPoint = null;
function aimTorch(e) {
  const hit = view.pick(e.clientX, e.clientY);
  if (!hit) return;
  const r = Math.max(sim.world.h, state.toolRadius * 0.5);
  torchPoint = hit.point.map((v, k) => v + hit.normal[k] * r);
  torchPoint[1] += r;
}
const stopSpray = () => {
  spraying = false;
  if (sim) sim.spray = null;
};
canvas.addEventListener('pointerleave', stopSpray);

/**
 * The walk-in start where a click hit (FEAT-263): the floor there, under the roof clicked in a place
 * underground or indoors, at a wall's foot (sim/walkStart.js); kept in the place (its zone), saved with
 * the scene; you face the way the camera looks. Also the Terrain mode's 📍 tool (editor/terrainMode.js).
 */
function setWalkStartAt(hit) {
  const w = sim.world;
  const zd = scene.zones?.[scene.zone];
  const cam = view.root.worldToLocal(view.camera.position.clone());
  const r = walkStartFromHit(w, hit, [cam.x, cam.y, cam.z], { enclosed: exposureOf(zd ?? scene) !== 'outdoor' || !!zd?.interior });
  notify(walkStartMessage(r), { key: 'walk-start', ms: 4500, error: !!r.refused });
  if (r.refused) return null;
  const start = setWalkStart(scene, r);
  sim.spawn = { p: start.p.slice(), yaw: start.yaw };
  sim.markers = [...sim.markers.filter((m) => m.kind !== 'walk'), walkMarker(sim)];
  view.markers.setMarkers(sim.markers, w);
  editor.files?.changed?.();
  return start;
}

/**
 * Edit world's 🔥 Fire at start dropped in the screen (FEAT-380): a fire start on what the click hit, in the place
 * you are in (add: beside the ones placed). The scene is built again by the editor (it ignites when built).
 * → the starts, or null (refused: said).
 */
function setFireStartAt(hit, { add = false } = {}) {
  const r = fireStartFromHit(sim.world, hit);
  if (r.refused) {
    notify(fireStartMessage(r), { key: 'fire-start', ms: 4500, error: true });
    return null;
  }
  const starts = setFireStart(scene, r, { add });
  notify(fireStartMessage(r, starts.length), { key: 'fire-start', ms: 4500 });
  return starts;
}

/**
 * Edit world's 🪂 Deploy here dropped in the screen (FEAT-380): the deploy point on the floor a click hit (as the
 * walk-in start: sim/walkStart.js), kept in the place you are in, saved with the scene; its marker drawn.
 */
function setDeployAt(hit) {
  const w = sim.world;
  const zd = scene.zones?.[scene.zone];
  const cam = view.root.worldToLocal(view.camera.position.clone());
  const r = deployFromHit(w, hit, [cam.x, cam.y, cam.z], { enclosed: exposureOf(zd ?? scene) !== 'outdoor' || !!zd?.interior });
  notify(deployMessage(r), { key: 'deploy-point', ms: 4500, error: !!r.refused });
  if (r.refused) return null;
  const d = setDeploy(scene, r);
  sim.markers = [...sim.markers.filter((m) => m.kind !== 'deploy'), deployMarker(sim, d)];
  view.markers.setMarkers(sim.markers, w);
  deployCtl.show(!!deployTarget(scene));
  editor.files?.changed?.();
  return d;
}

/** Point the extinguisher: the nozzle stands back from the target, up to the agent's range. */
function aim(e) {
  const hit = view.pick(e.clientX, e.clientY);
  if (hit) lastAim = hit.point;
  if (!lastAim) return;
  const ag = AGENTS[state.agent];
  const cam = view.camera.position;
  const t = lastAim;
  const d = [cam.x - t[0], cam.y - t[1], cam.z - t[2]];
  const len = Math.hypot(...d) || 1;
  const diag = Math.hypot(...sim.world.size);
  const reach = Math.min(ag.range, len * 0.85, diag * 0.45);
  const nozzle = d.map((v, k) => t[k] + (v / len) * reach);
  nozzle[1] = Math.max(sim.world.h * 2, Math.min(nozzle[1], t[1] + reach * 0.6));
  sim.spray = { agent: state.agent, nozzle, target: t, radius: Math.min(ag.radius, diag * 0.06), tank };
}
canvas.addEventListener('pointerup', (e) => {
  if (walk.active) return;
  if (e.button === 0 && torching) {
    torching = false;
    torchPoint = null;
    down = null;
    return;
  }
  if (e.button === 0 && spraying) {
    stopSpray();
    down = null;
    return;
  }
  if (!down || e.button !== 0) return;
  const moved = Math.hypot(e.clientX - down[0], e.clientY - down[1]);
  down = null;
  if (moved > 5) return;
  // a place of the world (its box or its name): go there (Edit world: editor.js asks pickPlace); not while
  // setting the walk-in start (a click past the catacombs' rock went to the island over them, FEAT-263)
  if (editor.mode === 'play' && state.tool !== 'walkstart') {
    const pl = placeAt(e);
    if (pl) return goToPlace(pl);
  }
  const hit = view.pick(e.clientX, e.clientY);
  if (!hit) return;
  // (a thing drawn only, with no voxel: the inspector and the door tool know it; the rest want a voxel)
  if (state.tool === 'inspect' && hit.thing) {
    inspected = hit.voxel;
    inspectedCloth = null;
    inspectedThing = hit.thing;
    showInspect();
    return;
  }
  if (state.tool === 'door' && hit.thing?.kind === 'door') {
    toggleDoor(sim, hit.thing.k);
    return;
  }
  // the walk-in start: on any floor, a deck drawn only too (sim/walkStart.js, FEAT-263)
  if (state.tool === 'walkstart') return void setWalkStartAt(hit);
  if (hit.voxel < 0) return;
  const w = sim.world;
  const [x, y, z] = w.coords(hit.voxel);
  const c = w.center(x, y, z);
  switch (state.tool) {
    case 'inspect':
      inspected = hit.voxel;
      inspectedCloth = hit.cloth ?? null; // (the wash on a line: its garment, as a whole)
      // (a gas cylinder, a fuel tank: the vessel as a whole, its pressure and why it did or did not burst)
      // (a parked car's voxel, what is left of a burnt boat: the car or the boat as a whole, sim/inspectVehicles.js)
      inspectedThing = w.vesselTag[hit.voxel] ? { kind: 'vessel', k: Math.abs(w.vesselTag[hit.voxel]) - 1 } : vehicleOfVoxel(w, hit.voxel);
      showInspect();
      break;
    case 'ignite':
      sim.ignite(c, state.toolRadius);
      break;
    case 'place': {
      const o = { type: addState.type, params: defaultParams(addState.type), x: hit.point[0], z: hit.point[2], rotation: 0, ignite: false };
      // on a deck, a roof or a hill: stand on what you clicked
      if (hit.point[1] > w.h * 1.5) o.y = hit.point[1];
      scene.objects.push(o);
      restart();
      setTool('inspect');
      break;
    }
    case 'firestart': {
      const start = { p: c, radius: Math.max(w.h * 2, state.toolRadius), power: defaultStartPower(w) };
      // (kept in the place you are in, as Edit world's 🔥 Fire at start keeps it: sim/sceneStarts.js, FEAT-380)
      setFireStart(scene, start, { add: e.shiftKey });
      for (const e of flattenObjects(scene.objects)) e.node.ignite = false;
      restart();
      break;
    }
    case 'door': {
      let d = doorOfVoxel(w, hit.voxel);
      if (d < 0) d = nearestDoor(w, hit.point, 1.5);
      if (d >= 0) toggleDoor(sim, d);
      break;
    }
    case 'inert': {
      const p = hit.point.map((v, k) => v + hit.normal[k] * Math.max(0.3, w.h * 2));
      sim.inertRoom(p);
      break;
    }
    case 'squadThreat':
      for (const s of sim.squads ?? []) s.setThreat(hit.point);
      break;
    case 'grenade': {
      // lob it from the camera so that it lands on the clicked spot
      const from = [view.camera.position.x, view.camera.position.y, view.camera.position.z];
      const d = hit.point.map((v, k) => v - from[k]);
      const T = Math.min(1.8, Math.max(0.4, Math.hypot(...d) / 10));
      sim.throwGrenade(from, [d[0] / T, d[1] / T + 0.5 * 9.81 * T, d[2] / T], state.grenadeKg * 4.6e6);
      break;
    }
    case 'water':
      sim.douse(c, state.toolRadius, state.waterLitres);
      break;
  }
});

// ---------------------------------------------------------------------------
let last = performance.now();
let weatherClock = 0;
let skyClock = 0;
function frame(now) {
  if (pageGone) return; // (let go on pagehide: ui/pageLife.js; a restored page loads again)
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (view.paused) {
    // the rig or the camp is shown: the world waits
    requestAnimationFrame(frame);
    return;
  }
  lap('input, story'); // (the profiler: sim/profile.js)
  input.poll(dt); // (the gamepad: ui/input.js)
  // (the game held: its menu open while you walk, or a scene loading)
  // (and a film held while its place comes in: cinema/filmHold.js)
  const held = (gameMenu.isOpen && walk.active) || loading.busy || !!intro?.holding;
  view.loadingHold = loading.busy;
  // a story being played (story/runner.js): the world's events through its graph, its choices' actions
  if (editor.mode === 'play') story.frame(dt);
  // the scene's game logic (FEAT-152: its rules and scripts, logic/logicRunner.js), while it plays
  logic.frame(dt, editor.mode === 'play');
  // a riot waiting for its city (a story's action, ?riot=60): it breaks out once the city is there
  if (pendingRiot && sim?.world?.city && !sim.world.city.view) {
    startRiot(sim, pendingRiot);
    pendingRiot = null;
  }
  // (hyper-focus: the world at a quarter of its speed while you hold it: sim/focus.js)
  sim.focusScale = walk.active ? walk.focusWorld ?? 1 : 1;
  if (story.talk) sim.focusScale = 0.1; // (talking with an agent: the world all but held: story/dialogueBox.js)
  lap('the walk (you)');
  if (walk.active && !held) walk.update(dt);
  if (walk.active && (sim?.world?.shipyards?.length || sim?.world?.voyageChats?.length)) yardTalk.frame(sim, sim.ai?.player?.p, dt);
  // the editor's overlays (fire starts, the walk-in start, patrol outlines, the dragons' routes; the
  // squads' routes, trails, tags and threat posts) only in Edit world: in Play, a walk-through or a
  // movie the scene is seen as it is
  const editOverlays = editor.mode === 'edit' && !walk.active && !view.cinema?.active;
  view.markers.visible = state.markers && editOverlays;
  if (view.enemies.viz) view.enemies.viz.show = squadState.paths && editOverlays;
  if (torching && torchPoint) sim.holdTorch(torchPoint, state.torchPower, Math.max(sim.world.h, state.toolRadius * 0.5));
  let overloaded = false;
  if (state.running && sim && !held) {
    // the walk-through runs in real time
    const simDt = dt * (walk.active ? 1 : state.timeScale) * (sim.focusScale ?? 1);
    // the weather changing by itself (outdoors, when set to): gusts, the wind veering, showers
    const W = settingsNow();
    const outdoor = exposureOf(placeNow()) === 'outdoor';
    // the sky's clock (sim/sky.js): the sun and the moon move, the light and the sky follow
    if (W.clock === 'running' && outdoor) {
      drift.stepClock(simDt, W);
      syncWeather(false);
      view.applySky(sim.weather);
      skyClock += dt;
      if (skyClock > 0.5) {
        skyClock = 0;
        skyCtl?.update();
      }
    }
    if (W.vary && W.vary !== 'fixed' && outdoor) {
      // (the time pane's speed set (FEAT-301): the weather on the same clock as the schedules)
      drift.step(timeClock.weather && W.clock === 'running' ? simDt * clockSpeed(W, 1) : simDt, W.vary);
      syncWeather(false);
      weatherClock += dt;
      if (weatherClock > 1) {
        // (the sky, the fog, the sea and the grass follow once a second)
        weatherClock = 0;
        view.applyWeather(sim.weather);
        wNow.now = weatherNowText();
        wNowCtl?.updateDisplay();
      }
    }
    // fixed steps, the remainder carried (sim/simulation.js tick: the same world on every machine and at
    // every frame rate; at most a few steps a frame, by count: hazard 11)
    const done = sim.tick(dt, { rate: (walk.active ? 1 : state.timeScale) * (sim.focusScale ?? 1) });
    speed += (done / Math.max(dt, 1e-3) - speed) * 0.1;
    // (a frame that could not do all its steps: what can wait waits, not the world: the detail
    // patches' share cut, the background builds left for the next frame)
    overloaded = !!sim.lastTick?.capped;
    // the candles near the camera in fine detail (sim/patches.js), within a work count a frame
    if (sim.patches) sim.patches.enabled = state.detail;
    if (sim.patches) sim.patches.reach = lod.bias;
    sim.patches?.update(view.cameraLocal(), overloaded ? PATCH.work / 4 : PATCH.work);
  } else speed *= 0.9;
  lap('places, proxies, trains, ships');
  timeFrame(dt); // (the time pane: the vehicle of a departure followed, its read-out: ui/timePane.js, FEAT-301)
  // (the follow cam put where its round is after the step: player/walk.js reframeFollow)
  if (walk.active && walk.follow) walk.reframeFollow?.();
  if (scene.zones) updateProxies();
  if (walk.active && walk.onBody?.b?.rail && scene.zones) followTrain();
  if (walk.active && walk.onBody?.b?.ship && scene.zones) followShip();
  if (walk.active && scene.zones) followBorder(); // (on foot or at the wheel into the area beside: PLAN3 FS)
  runNeighbours(dt, overloaded);
  if (!overloaded) prebuild.pump();
  view.placeBusy = !!prebuild.busy; // (a place built in the background: not the scene's pace, render/view.js governQuality)
  updatePlaces(dt);
  // (the object ⌖ Focused in Edit world followed as it moves, FEAT-310: then not the battle)
  const focusing = editor.followFocus(dt, editor.mode === 'edit' && !walk.active && !view.cinema?.active);
  if (shipCam.on && !focusing && !walk.active && !view.cinema?.active && !scene.zones && sim?.world?.frigates?.length) {
    const f = followShips(view.camera.position, view.controls.target, sim.world, dt, { state: shipCam });
    if (f) {
      view.controls.maxDistance = Math.max(view.controls.maxDistance, f.want * 1.3);
      view.controls.update();
    }
  }
  lap('render (the view)');
  updateTreeWinds(performance.now() / 1000);
  view.render(dt, sim);
  const perfEl = document.getElementById('perf');
  if (perfEl) {
    perfEl.hidden = editor?.mode === 'play';
    perfEl.textContent = `FPS ${fps.toFixed(0)} · △ ${Number(view.renderer?.info?.render?.triangles ?? 0).toLocaleString()}`;
  }
  if (!loadHas('ready')) loadWatch();
  lap('HUD, subtitles');
  updateHud(dt);
  subtitles.update(dt, sim?.world);
  lap(null);
  profFrame(Math.min(1, dt));
  profiler.update(dt);
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------------------
// The editor: Play / Edit world / Rig (editor/editor.js); on a game page Play's shell in its place (ui/playShell.js)
const editorCtx = {
  view,
  get scene() {
    return scene;
  },
  get sim() {
    return sim;
  },
  weather: () => weather,
  weatherHere: () => settingsNow(), // the settings of where you are (the zone's own, or the scene's)
  // (the weather's settings changed: into the simulation and the view at once, no rebuild; the
  // Terrain mode's weather panel, PLAN3 CW)
  applyWeather: () => {
    syncWeather();
    if (sim) view.applySky?.(sim.weather);
  },
  place: () => placeNow(),
  load,
  restart,
  state,
  setTool,
  playGui: gui,
  get walk() {
    return walk;
  },
  get story() {
    return story;
  },
  io,
  // the scene's files (editor/fileMenu.js): their bakes, how a scene is played (walking, its film)
  files: { bakes, startWalk: () => startWalk(), playMovie: () => (isFilm(scene) ? !!playIntro() : false) },
  /** A scene opened behind the loading screen (as the game's menu opens one): built, its textures, settled. */
  openScene: async (desc, key, name) => {
    while (loading.busy) await new Promise((r) => setTimeout(r, 100));
    if (walk.active) walk.exit();
    await loading.run(t('load.scene', { name: name ?? desc.name ?? '' }), [
      [t('load.world'), () => editor.open(desc, key), 4],
      [t('load.bake'), () => bakePBR(view.pbrRenderer, presetOf(view.quality.level).tex).catch(() => {}), 1],
      [t('load.settle'), () => settleScene(), 2],
    ]);
  },
  activateZone,
  goToPlace,
  deploy,
  // (the walk-in start on the floor a click hit: the Terrain mode's 📍 tool too, FEAT-263)
  setWalkStartAt: (hit) => setWalkStartAt(hit),
  // (Edit world's sub navigation: the fire at start and the deploy point dropped in the screen, FEAT-380)
  setFireStartAt: (hit, o) => setFireStartAt(hit, o),
  setDeployAt: (hit) => setDeployAt(hit),
  setNoFire: () => setNoFire(scene),
  useScenarioFire: () => useScenarioFire(scene),
  fireState: () => fireStateOf(scene),
  deployTarget: () => deployTarget(scene),
  pickPlace: (e) => {
    const pl = placeAt(e);
    if (pl) goToPlace(pl);
    return !!pl;
  },
  // (Play's shell asks for the editor: another mode, File › Open, a project file; ui/playShell.js)
  openEditor: (m, what) => openEditor(m, what),
};
let editor = GAME.play ? new PlayShell(editorCtx, { editable: GAME.editable }) : new Editor(editorCtx);
/**
 * The editor opened on a page that played without it (?play=1: ui/playShell.js): its module loaded now, made over the
 * same context, the shell let go, the scene open handed to its files, then the mode asked for. → the Editor (null on a
 * game page, which has none).
 */
let editorLoading = null;
async function openEditor(m = 'play', what) {
  if (!(editor instanceof PlayShell)) {
    if (m) await editor.setMode(m, what);
    return editor;
  }
  if (!GAME.editable) return null;
  const shell = editor;
  editorLoading ??= loadEditor().then((mod) => {
    Editor = mod.Editor;
    if (editor !== shell) return editor;
    shell.dispose();
    editor = new Editor(editorCtx);
    editorWired();
    // (the scene open as the Editor's open would have left it: opened from a key, nothing changed)
    editor.files?.opened?.({ id: shell.key, example: !!shell.key, name: shell.key ? `${shell.key}.scene.json` : null });
    return editor;
  });
  const ed = await editorLoading;
  if (m && m !== ed.mode) await ed.setMode(m, what);
  return ed;
}

// ---------------------------------------------------------------------------
// Firefighter walk-through
const walk = new Walkthrough(view, {
  getSim: () => sim,
  onPortal: (pt) => switchZone(pt),
  // E by an agent the story has a conversation with: the dialogue box (story/dialogueBox.js)
  talk: (p) => talkTo(p),
  zones: zonesApi,
  // no firefighter's kit where the place (or the scene) says so (its walkKit 'civilian': the Port city's places)
  // (or none where the place is of a time before it: the arena's knights, audio/ambience.js sceneKit)
  civilian: () => (placeNow()?.walkKit ?? scene.walkKit ?? sceneKit(sim?.world)) === 'civilian',
  // your loadout where the place (or the scene) gives one (its playerKit: ai/loadout.js fields over the firefighter's, ai/swim.js PLAYER_KIT)
  playerKit: () => placeNow()?.playerKit ?? scene.playerKit ?? null,
  // a thermal imaging camera sees heat, and sees through smoke
  onThermal: (on) => {
    view.voxels.mode = on ? 'thermal' : state.mode;
    view.smoke.enabled = on ? false : state.smoke;
  },
  // H / F6: first or third person, kept as the game's setting (player/view/viewMode.js)
  onView: (v) => {
    settings.game = { ...(settings.game ?? {}), view: v };
    saveSettings(settings);
  },
});
document.getElementById('walkLeave').addEventListener('click', () => walk.exit());
document.getElementById('walkDownLeave').addEventListener('click', () => walk.exit());
document.getElementById('walkRespawn').addEventListener('click', () => {
  walk.respawn();
  walk.resume();
});
// ---------------------------------------------------------------------------
// The game's settings, its input layer and its menu (ui/settings.js, ui/input.js, ui/gameMenu.js)
const settings = loadSettings();
// your own voice (audio/voice.js: your shouts, your cough, your lines in a conversation)
setPlayerVoice(settings.voice);
/** A line of text over the view for a few seconds (a story's message when you are not walking). */
function toast(t) {
  notify(t, { ms: 4000 });
}
// a story played (story/runner.js; made in the Story mode: story/storyPage.js)
const story = new StoryRunner({
  getSim: () => sim,
  place: () => scene.zone ?? state.scenario,
  load: (k, place) => {
    const go = () => place && scene.zones?.[place] && activateZone(place);
    if (!k || k === state.scenario) return go();
    // (a scene of the open project, `@<id>`: the editor's files open it, FEAT-9)
    const own = editor.files.openSceneKey(k);
    if (own) return void own.then(go).catch((e) => toast(`Could not open ${k}: ${e.message}`));
    // (its file read first: a scene of its own, not a page's nor a variant)
    SCENES.open(k)
      .then((o) => {
        if (o && !o.page && !o.base && k !== state.scenario) {
          state.scenario = k;
          editor.open(o.scene, k);
        }
        go();
      })
      .catch((e) => toast(`Could not open ${k}: ${e.message}`));
  },
  say: (t) => (walk.active ? walk.say(t, 4) : toast(t)),
  player: () => (walk.active ? [walk.pos.x, walk.pos.y, walk.pos.z] : null),
  alarm: (a) => sim?.world.alarms?.length && raiseAlarm(sim.world, a),
  riot: (o) => (pendingRiot = { ...o }),
  // a camera riding with what is in the air (cinema/followCam.js): your view in Play
  followCam: (o) => walk.active && walk.followCam?.(o),
  // a movie node (story/story.js MOVIES): the intro or another film, or a sequence of the place's 🎬 Movie; the story waits till done
  movie: (m, done) => playStoryMovie(m, done),
  canPlay: () => editor.mode === 'play' && !loading.busy && !intro && !view.cinema?.active,
});
// the scene's game logic (FEAT-152: scene.logic, its rules and scripts; logic/), with the story's hooks
const logic = new LogicRunner({ ...story.h, scene: () => scene });
/**
 * A story's movie (story/runner.js playMovie): m.film a film scene (the intro: its scene opened if it is
 * not the one shown, played by the intro's player; at its end you walk where it leaves you), or
 * m.sequence a sequence of the 🎬 Movie of the place you are in (cinema/director.js playMovie). m.skip
 * false: Esc and the skip button do nothing. done('ended' | 'skipped' | 'missing') when it is over.
 * → false when it cannot be played (the story goes on).
 */
function playStoryMovie(m, done) {
  if (m.film) {
    if (!SCENE_LIST.some((e) => e.id === m.film && e.movie)) return false;
    const play = () => playIntro({ skippable: m.skip !== false, onEnd: (how) => done(how) });
    if (state.scenario === m.film && isFilm(scene)) return !!play();
    // (its file read first: a film's scene opened, then played; not a film: the story goes on)
    SCENES.open(m.film)
      .then((o) => {
        if (!o || !isFilm(o.scene)) return done('missing');
        state.scenario = m.film;
        editor.open(o.scene, m.film);
        if (!play()) done('missing');
      })
      .catch(() => done('missing'));
    return true;
  }
  const D = view.cinema;
  if (m.sequence == null || !D) return false;
  const prev = D.onStop;
  const end = (how) => {
    if (D.onStop === onStop) D.onStop = prev;
    done(how);
  };
  const onStop = (kind) => kind === 'movie' && end(D.skipped ? 'skipped' : 'ended');
  D.onStop = onStop;
  D.playMovie({ sequence: m.sequence })
    .then(() => {
      // (no such sequence, or no clips in it: nothing played)
      if (D.kind !== 'movie') return end('missing');
      D.locked = m.skip === false;
    })
    .catch(() => end('missing'));
  return true;
}
const subtitles = new Subtitles(); // (ui/subtitles.js: what is said, at the bottom of the screen)
const profiler = new ProfilerView(); // (ui/profiler.js: F3, where a step's time goes)
// (the renderer drawing, named at the readout's head: WebGL2 or WebGPU and the GPU; FEAT-332)
profiler.renderer = () => view.gpu.label + (view.gpu.want !== 'webgl' && view.gpu.path !== 'webgpu' ? ` (${view.gpu.want === 'auto' ? 'Auto' : 'WebGPU asked for'}: ${view.gpu.reason})` : view.gpu.want === 'auto' ? ' (Auto)' : '');
function applySettings(s) {
  // language and accessibility (ui/i18n.js; style.css: the palette's colours, the interface's size)
  const A = s.access;
  if (A.lang !== getLang()) {
    setLang(A.lang);
    if (typeof gameMenu !== 'undefined') gameMenu.relabel();
  }
  subtitles.on = A.subtitles;
  const R = document.documentElement.style;
  R.setProperty('--ui-scale', String(A.uiScale));
  R.setProperty('--sub-scale', String(A.subSize));
  for (const p of PALETTES) document.body.classList.toggle('palette-' + p, A.palette === p);
  document.body.classList.toggle('reduce-motion', !!A.reduceMotion);
  walk.reduceMotion = !!A.reduceMotion;
  const G = s.graphics;
  // (...&quality=high: a level held for this page, whatever the settings say: captures on a loaded machine)
  const urlQuality = levelOf(pageQuery(location.search).get('quality')); // (a look bench shot's tier too: render/lookBench.js)
  const level = urlQuality ?? levelOf(G.quality); // (render/quality.js: 0 ultra .. 4 lowest; auto: null)
  view.quality.base = Math.min(window.devicePixelRatio || 1, 2) * G.renderScale;
  view.forceNoShadows = !G.shadows;
  view.adaptive = urlQuality == null && G.quality === 'auto';
  view.setQuality(level ?? view.quality.level);
  lod.bias = G.detail;
  view.grassUser = G.grass; // (the quality level thins it further: render/view.js setQuality)
  view.trees.setGrassDetail?.(G.grass * presetOf(view.quality.level).grass);
  // the world's surface: smooth and textured, or the cubes (render/worldSurface.js, render/voxels.js)
  view.surfaceMode = state.surfaces = G.worldSurface === 'cubes' ? 'voxels' : 'smooth';
  surfacesCtl?.updateDisplay();
  walk.baseFov = G.fov;
  if (walk.active && !walk.flight) view.camera.fov = G.fov;
  view.camera.far = G.viewDistance;
  view.camera.updateProjectionMatrix();
  view.setWaterReflections(G.waterReflections); // (render/waterMirror.js)
  view.setVolumetricFog(G.volumetricFog); // (the volumetric fog: render/froxelFog.js, AAA-24)
  view.toneSetting = G.tone; // (the tone curve: render/toneCurve.js; view.applyTone puts it on each frame)
  // Play's view option: a film look, lens flare, motion blur, depth of field over your view (cinema/director.js renderPlay)
  view.playLook = { look: G.look, flare: G.flare, motionBlur: G.motionBlur, dof: G.dof };
  view.playLookGate = () => walk.active;
  setMotionSetting(G.motionMatching); // (people's motion matching and foot locking: operator/motionMatch.js)
  walk.sound?.setVolumes?.(s.sound);
  walk.lookSens = s.controls.sensitivity;
  walk.invertY = s.controls.invertY;
  walk.setView?.(viewModeOf(s)); // (first or third person: player/view/viewMode.js)
  input.refresh();
}
const gameMenu = new GameMenu({
  walk,
  // (Graphics › Renderer's line under it: what this page draws with now, render/gpuPath.js via the view)
  gpu: () => view.gpu,
  getSettings: () => settings,
  apply: (s) => applySettings(s),
  // (the open project's own scenes first, `@<id>`, then the examples': editor/fileMenu.js sceneChoices, FEAT-9)
  get scenes() {
    return editor.files.sceneChoices(Object.entries(scenarioNames).map(([name, k]) => [k, name]));
  },
  scene: () => editor.files.sceneKey() ?? state.scenario,
  chooseScene: (k) => {
    gameMenu.close();
    walk.exit();
    // (one of the open project's scenes: opened from its folder by the editor's files)
    const own = editor.files.openSceneKey(k);
    if (own) return void own.catch((e) => toast(String(e?.message ?? e)));
    if (pageMode(k)) {
      editor.setMode(pageMode(k));
      state.scenario = k;
      return;
    }
    // (the loading screen while it is built: ui/loading.js)
    loading
      .run(t('load.scene', { name: SCENE_LIST.find((e) => e.id === k)?.title ?? k }), [
        [t('load.world'), async () => editor.open((await SCENES.open(k)).scene, k), 4],
        [t('load.bake'), () => bakePBR(view.pbrRenderer, presetOf(view.quality.level).tex), 1],
        [t('load.settle'), () => settleScene(), 2],
      ])
      .catch((e) => toast(String(e?.message ?? e)));
    state.scenario = k;
  },
  startWalk: () => startWalk(),
  leave: () => walk.exit(),
  devPanel: (on) => document.body.classList.toggle('devpanel', on),
  devPanelOn: () => document.body.classList.contains('devpanel'),
  saves: null, // (below: the saved games)
});
const input = new InputLayer({ getSettings: () => settings, walk, menu: gameMenu });
gameMenu.host.input = input;
input.install();
walk.menu = gameMenu;
// conversations with agents (story/dialogue.js): E by one the story playing has a conversation with
const dialogueBox = new DialogueBox({ walk, input });
// the shipyard's captain and master talking (src/story/yardTalk.js): their lines in it while you stand by
const yardTalk = new YardTalkUI({ box: dialogueBox, speak: (p) => talkTo(p, 6) });
function talkTo(p, reach = undefined) {
  if (dialogueBox.isOpen) return false;
  const near = editor.mode === 'play' ? story.talkNear(p) : null;
  if (near) {
    dialogueBox.open(story.open(near));
    return true;
  }
  // a voyage's crew (src/story/crewTalk.js): ashore or in their boat at a stop, your replies change what they do
  const crew = crewNear(sim, p, reach);
  if (!crew) return false;
  dialogueBox.open(story.open({ agent: crew.e, conv: crewConversation(crew) }));
  return true;
}
story.h.crewReply = (agent, crew) => applyCrewReply(sim, agent, crew);
applySettings(settings);

// ---------------------------------------------------------------------------
// Saved games (PLAN3 phase BU): the world, you, the story as a snapshot (sim/snapshot.js) in the
// browser's IndexedDB (ui/saveStore.js); F5 quick save, F9 quick load, the menu's slots. A save is
// read back into the same scene built afresh (the same place, walking if you were), everything
// written over in place; a car, a boat or a helicopter you were in boarded again.
const saveStore = openSaveStore();
/** What the snapshot leaves out: the view, the sound, the menus, the editor (none of it the game's state). */
const opaqueSet = () => new Set([view, walk.view, walk.sound, walk.hooks, walk.menu, walk.flight, walk.el, gameMenu, input, dialogueBox, editor, prebuild, story.h, story.talk, subtitles, profiler, loading].filter(Boolean));
/** The classes a loaded game may need that a scene just built may not have yet. */
const SAVE_CLASSES = {};
/** The game's state: the world (sim), you (the walk), the story's run, the clock and the weather's drift. */
const gameRoot = () => ({ sim, walk: walk.active ? walk : null, story: { story: story.story, run: story.run, seen: story.seen }, state: { timeScale: state.timeScale, running: state.running }, drift });
/** The vehicle you are in: its list and place in it (boarded again on loading). */
function rideOf() {
  const F = walk.active ? walk.flight : null;
  const W = sim?.world;
  if (!F || !W) return null;
  if (F.c) return { kind: 'car', i: W.cars?.indexOf(F.c) ?? -1 };
  if (F.f) return { kind: 'boat', i: W.floats?.indexOf(F.f) ?? -1 };
  if (F.spec) return { kind: 'heli', i: W.helis?.indexOf(F.spec) ?? -1 };
  return { kind: 'jet', i: -1 };
}
function reboard(ride) {
  if (!ride || !walk.active || ride.i < 0) return;
  const W = sim.world;
  const v = ride.kind === 'car' ? W.cars?.[ride.i] : ride.kind === 'boat' ? W.floats?.[ride.i] : ride.kind === 'heli' ? W.helis?.[ride.i] : null;
  if (!v) return;
  // (your seat in it as it was saved: free, for you to take again)
  for (const st of v.seats ?? [])
    if (st.who?.player) {
      st.who = null;
      if (v.load) v.load = Math.max(0, v.load - 85);
    }
  // (back in at once: not by the getting-in clip, vehicles/core/boardClip.js)
  if (ride.kind === 'car') walk.boardCarNow(v);
  else if (ride.kind === 'boat') walk.boardBoatNow(v);
  else if (ride.kind === 'heli') walk.boardHeliNow(v);
}
const sceneJSON = () => {
  try {
    return JSON.parse(JSON.stringify(scene));
  } catch {
    return null;
  }
};
const saves = {
  canSave: () => editor.mode === 'play' && !!sim && !intro && !loading.busy,
  list: async () => (await saveStore).list(),
  remove: async (id) => (await saveStore).remove(id),
  async save(id) {
    if (!saves.canSave()) throw new Error(t('save.cannot'));
    const meta = {
      v: 1,
      scenario: state.scenario,
      sceneName: scene.name ?? state.scenario,
      zone: scene.zone ?? null,
      placeName: scene.zones?.[scene.zone]?.name ?? null,
      walking: walk.active,
      ride: rideOf(),
      time: sim.world.time,
      savedAt: Date.now(),
    };
    const T = [performance.now()];
    const bytes = await saveSnapshot(gameRoot(), { ...meta, scene: sceneJSON() }, { opaque: opaqueSet() });
    T.push(performance.now());
    await (await saveStore).put(id, { ...meta, size: bytes.length }, bytes);
    T.push(performance.now());
    saves.lastSave = { snapshotMs: Math.round(T[1] - T[0]), storeMs: Math.round(T[2] - T[1]), bytes: bytes.length }; // (what it took)
    return meta;
  },
  async load(id) {
    const rec = await (await saveStore).get(id);
    if (!rec) throw new Error(t('save.none'));
    let raw = null, meta = null;
    await loading.run(t('load.title'), [
      [t('load.snapshot'), async () => {
        const b = rec.bytes instanceof Uint8Array ? rec.bytes : new Uint8Array(rec.bytes);
        raw = b[0] === 0x1f && b[1] === 0x8b ? await gunzip(b) : b;
        meta = readMeta(raw);
      }],
      [t('load.world'), async () => {
        gameMenu.close();
        dialogueBox.isOpen && dialogueBox.back?.();
        if (walk.active) walk.exit();
        if (editor.mode !== 'play') editor.setMode('play');
        const known = meta.scenario ? await SCENES.open(meta.scenario) : null;
        const desc = meta.scene ?? known?.scene;
        editor.open(desc, known ? meta.scenario : null);
        if (meta.zone && scene.zones?.[meta.zone] && scene.zone !== meta.zone) activateZone(meta.zone);
      }, 4],
      [t('load.restore'), () => {
        if (meta.walking) startWalk();
        const root = gameRoot();
        const r = restoreGraph(raw, root, { opaque: opaqueSet(), classes: SAVE_CLASSES });
        if (r.unknownClasses.length) console.warn('saved game: classes not found, made plain:', r.unknownClasses);
        if (meta.rng) setRandomState(meta.rng);
        story.story = root.story.story;
        story.run = root.story.run;
        story.seen = root.story.seen;
        story.world = sim.world;
        Object.assign(state, root.state);
        sim.world.geomVersion++;
        sim.world.structureDirty = sim.world.listDirty = true;
        syncWeather(false);
        view.setWorld(sim.world, null, true, sim.markers);
        view.applyWeather(sim.weather);
        updateProxies(true);
        reboard(meta.ride);
        subtitles.world = null;
      }, 2],
      [t('load.bake'), () => bakePBR(view.pbrRenderer, presetOf(view.quality.level).tex)],
      [t('load.settle'), () => settleScene()],
    ]);
    if (walk.active) {
      walk.padEngaged = !!input.pad();
      walk.say(t('save.loaded', { slot: slotLabel(id, t) }), 3);
    } else toast(t('save.loaded', { slot: slotLabel(id, t) }));
  },
};
gameMenu.host.saves = saves;
const tell = (text) => (walk.active ? walk.say(text, 3) : toast(text));
async function quickSave() {
  try {
    await saves.save('quick');
    tell(t('save.saved', { slot: slotLabel('quick', t) }));
  } catch (e) {
    tell(t('save.failed', { why: e?.message ?? e }));
  }
}
async function quickLoad() {
  try {
    await saves.load('quick');
  } catch (e) {
    tell(t('save.loadFailed', { why: e?.message ?? e }));
  }
}
// an autosave as you arrive in another place (at most every two minutes)
let lastAutosave = -Infinity;
function autosave() {
  if (!saves.canSave() || !walk.active || performance.now() - lastAutosave < 120000) return;
  lastAutosave = performance.now();
  setTimeout(() => saves.save('auto').catch((e) => console.warn('autosave failed', e)), 1500);
}
// F5 / F9 / F3 (ui/settings.js quickSave, quickLoad, profiler: their keys, or the canonical one the input layer sends)
window.addEventListener('keydown', (e) => {
  if (e.repeat || dialogueBox.isOpen || input.capture || loading.busy) return;
  if (e.target?.closest?.('input, textarea, select, [contenteditable]')) return;
  const is = (id) => settings.controls.keys[id]?.includes(e.code) || e.code === canonical(id);
  if (is('quickSave')) {
    e.preventDefault();
    quickSave();
  } else if (is('quickLoad')) {
    e.preventDefault();
    quickLoad();
  } else if (is('profiler')) {
    e.preventDefault();
    profiler.toggle();
  }
});
window.fireSaves = { saves, quickSave, quickLoad, profiler, loading, subtitles, gameRoot, opaqueSet };

/** Into the walk-through: at the walk-in start, or at `at` ({ p, yaw }: a deploy point, FEAT-380) this once. */
function startWalk(at = null) {
  inspected = -1;
  inspectedCloth = null;
  inspectedThing = null;
  $('inspect').hidden = true;
  const keep = sim.spawn;
  if (at) sim.spawn = at;
  try {
    walk.enter();
  } finally {
    sim.spawn = keep;
  }
}

// deep links: ?scenario=catacombs&zone=catacombs&walk=1&at=x,y,z,yaw,pitch opens a scene
// (and a zone of it) straight in the walk-through, standing at a given spot
// (...&bench=<shot>&tier=<tier>: the shot's own parameters filled in, render/lookBench.js pageQuery)
const qs = pageQuery(location.search);
/** A dry, sunny gale blowing north (off the sea onto the camp island's south beach): the sand blows (sim/sand.js). */
const DRY_GALE = { windSpeed: 12, windDir: 270, rain: 0, humidity: 0.45, fog: 0, sunshine: 0.9 };
// ...&voxel=1.5: every scene's voxels 1.5x their size; ...&detailvoxel=0.7: the close-up detail's
if (Number(qs.get('voxel')) > 0) state.voxelScale = Number(qs.get('voxel'));
// ...&solver=cpu|gpu|auto: where the air model runs (Simulation › Grid solvers)
if (['cpu', 'gpu', 'auto'].includes(qs.get('solver'))) state.solver = qs.get('solver');
// ...&lod=2: the level-of-detail bias (render/lod.js; 0.25..3)
if (Number(qs.get('lod')) > 0) lod.bias = Number(qs.get('lod'));
// ...&vision=xray|echo: see into people (render/anatomyVision.js; Y in the walk-through)
if (['xray', 'echo'].includes(qs.get('vision'))) view.setVision(qs.get('vision'));
if (Number(qs.get('detailvoxel')) > 0) state.patchScale = PATCH.scale = Number(qs.get('detailvoxel'));
// no graphics card (rendering in software): fewer close-up objects at once
if (view.softwareGpu) PATCH.maxActive = 4;
// (old keys that are now a place of a world: ?scenario=laundry opens the carrier's world at the
// lake house's garden, ?scenario=catacombs under the church, ?scenario=winterTea the lake frozen)
/**
 * The scene a link asks for (?scenario=…&zone=…&cam=…&look=…&time=…&season=…), its description set
 * up as the link says: at the page's start, and for another scene opened in this page (openPage).
 * ?warm=1 without a scenario: the showcase's warm-up (ui/showcaseWarm.js), not the carrier.
 */
/**
 * The scene file a link names (PLAN3 EP): ?project=<example>[&scene=<a scene of it>], or ?scene=<an
 * example's id (a project's, or a scene's in one: an old key)> or <the address of a .scene.json>.
 * → { id, url (an address, not an example) } or null (?scenario=…: the scene from the code).
 */
function sceneFileQuery(q) {
  if (q.get('scenario')) return null;
  const p = q.get('project'), s = q.get('scene');
  if (!p && !s) return null;
  return { id: p ? s ?? p : s, url: !p && /[/.]/.test(s) };
}

async function sceneOfQuery(qs) {
  if (qs.get('warm') && !qs.get('scenario')) return warmScene();
  // ...&project=<example>, &scene=<example id or a .scene.json's address>: a scene file (opened once the page is up: below), a small ground till then
  if (sceneFileQuery(qs)) return { name: 'Opening…', world: { size: [8, 4, 8], h: 0.25, ground: 'soil' }, objects: [] };
  // (the key's scene file, public/examples/scenes/: a variant opens its world at its place, PLAN3 HE; a page's, as the rig: the carrier behind it)
  const asked = await SCENES.open(qs.get('scenario'));
  const own = asked && !asked.page ? asked : null;
  if (own) state.scenario = own.base ?? own.id;
  const sc = own?.scene ?? (await SCENES.open(state.scenario)).scene;
  const zone = qs.get('zone');
  if (sc.zones && sc.zones[zone]) sc.startZone = zone;
  // ...&place=park: started at a named place (a zone by its key or name, a city's park, station or building:
  // world/namedPlace.js), the camera looking at it (FEAT-292: for the checks)
  if (qs.get('place')) {
    const P = namedPlace(sc, qs.get('place'));
    if (!P) console.warn(`place: no place "${qs.get('place')}" in this scene`);
    else {
      if (P.zone && sc.zones?.[P.zone]) sc.startZone = P.zone;
      const zd = sc.zones?.[sc.startZone] ?? sc;
      if (P.camera) zd.view = { ...zd.view, camera: P.camera, ...(P.target ? { target: P.target } : {}), walk: false };
    }
  }
  // ...&cam=x,y,z&look=x,y,z: the camera (and what it looks at) in the place it starts in, its frame
  {
    const cam = (qs.get('cam') ?? '').split(',').map(Number);
    const look = (qs.get('look') ?? '').split(',').map(Number);
    const zd = sc.zones?.[sc.startZone] ?? sc;
    if (cam.length === 3 && cam.every(Number.isFinite)) zd.view = { ...zd.view, camera: cam, walk: false };
    if (look.length === 3 && look.every(Number.isFinite)) zd.view = { ...zd.view, target: look };
  }
  // (the weather of the place it starts in: its own, the one it shares, or the scene's)
  const startWeather = (o = {}) => {
    const zd = sc.zones?.[sc.startZone];
    const src = zd?.weather ? zd : sc.zones?.[zd?.weatherOf]?.weather ? sc.zones[zd.weatherOf] : sc;
    return (src.weather = { ...(src.weather ?? {}), ...o });
  };
  // ...&season=winter: a winter's day (snow lying, snow falling)
  if (SEASONS[qs.get('season')]) startWeather({ ...SEASONS[qs.get('season')], season: qs.get('season') });
  // ...&thaw=1: the snow lying, a sunny day above freezing (it melts, the roofs drip)
  if (qs.get('thaw')) startWeather({ ambient: 5, rain: 0, sunshine: 1, humidity: 0.7, fog: 0 });
  // ...&dew=1: a still, misty morning, the air at its dew point (dew on the grass; frost if it is freezing)
  if (qs.get('frost')) startWeather({ ambient: -12, rain: 0, windSpeed: 3, sunshine: 0.6, iceCover: 0.15, season: 'winter', snowCover: 0.05 });
  if (qs.get('freeze')) startWeather({ ambient: -15, rain: 0, windSpeed: 4, sunshine: 0.3, iceCover: 0, iceSpeed: 600, season: 'winter' });
  if (Number.isFinite(Number(qs.get('ice'))) && qs.get('ice')) startWeather({ iceCover: Number(qs.get('ice')), ambient: Math.min(startWeather().ambient ?? 0, -2) });
  if (qs.get('dew')) startWeather({ humidity: 0.99, fog: 0.2, windSpeed: 0.5, rain: 0 });
  // ...&dryGale=1: a dry, sunny gale off the sea (from the south): the beach's dry sand blows (sim/sand.js)
  if (qs.get('dryGale')) startWeather(DRY_GALE);
  // ...&time=21:30&day=172 (or &date=2026-06-21)&clock=running&timeSpeed=60&lat=51.5: the sky's
  // clock (sim/sky.js): the time of day, the date, fixed or running and how fast, the latitude;
  // &kp=6: the sun's activity (the aurora: sim/aurora.js)
  {
    const o = {};
    const tm = /^(\d{1,2})(?::(\d{2}))?$/.exec(qs.get('time') ?? '');
    if (tm) o.time = (Number(tm[1]) % 24) + Number(tm[2] ?? 0) / 60;
    const dt = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(qs.get('date') ?? '');
    if (dt) Object.assign(o, { year: Number(dt[1]), day: dayOfDate(Number(dt[1]), Number(dt[2]), Number(dt[3])) });
    if (Number(qs.get('day')) >= 1) o.day = Math.min(366, Math.round(Number(qs.get('day'))));
    if (Number(qs.get('year')) > 0) o.year = Math.round(Number(qs.get('year')));
    if (['fixed', 'running'].includes(qs.get('clock'))) o.clock = qs.get('clock');
    if (Number(qs.get('timeSpeed')) > 0) o.timeSpeed = Number(qs.get('timeSpeed'));
    for (const [k, key] of [['lat', 'latitude'], ['lon', 'longitude'], ['tz', 'utcOffset'], ['kp', 'kp']]) if (qs.get(k) !== null && Number.isFinite(Number(qs.get(k)))) o[key] = Number(qs.get(k));
    if (Object.keys(o).length) startWeather(o);
  }
  // (its city buildings' files: read before it is built, FEAT-205)
  await loadCityFiles(sc).catch((e) => console.warn('city files', e?.message ?? e));
  // (and its lands' files, so the first build is not put off past the query's steps, files/landFiles.js)
  await loadSceneLands({ ...sc, voxelScale: state.voxelScale }).catch((e) => console.warn('land files', e?.message ?? e));
  // (and its library objects' entries, so the first build is not left to a later frame that finds no scene: WP-PARKS2's wait in load())
  await loadSceneEntries(sc).catch((e) => console.warn('scene entries', e?.message ?? e));
  return sc;
}
load(await sceneOfQuery(qs));
// (a city building whose file was made after it was asked for (a set changed in the editor): the scene built again with it)
cityFiles.onMade = () => load(scene, false);
/**
 * What a link asks for once its scene is loaded: the snow, the weather, a blast, a riot, where you
 * are put down, walking (&walk=1&at=…), the scene run on (&advance=s). At the page's start and after
 * openPage.
 */
async function applyQuery(qs) {
// ...&snow=0.4: that much snow lying
if (qs.get('snow') !== null && Number.isFinite(Number(qs.get('snow')))) setSnow(Number(qs.get('snow')));
// ...&storm=1: a gale with rain; ...&wind=12&rain=8: the weather to start with (wind m/s, rain mm/h)
if (qs.get('storm')) Object.assign(settingsNow(), { windSpeed: 24, rain: 25, humidity: 0.97, fog: 0.15, lightning: 3 });
if (qs.get('vary') in VARY) settingsNow().vary = qs.get('vary');
for (const [k, key] of [['wind', 'windSpeed'], ['winddir', 'windDir'], ['rain', 'rain'], ['hail', 'hail'], ['hailsize', 'hailSize'], ['fog', 'fog'], ['lightning', 'lightning']]) {
  const v = Number(qs.get(k));
  if (qs.get(k) !== null && Number.isFinite(v)) settingsNow()[key] = v;
}
syncWeather();
buildWeatherFolder();
// ...&blast=x,y,z,energy: an explosion there after a second (for testing: energy in J, a grenade ~6e5)
if (qs.get('blast') && !(Number(qs.get('advance')) > 0)) {
  const [bx, by, bz, be] = qs.get('blast').split(',').map(Number);
  if ([bx, by, bz].every(Number.isFinite)) setTimeout(() => import('./sim/explosions.js').then(({ explode }) => explode(sim, [bx, by, bz], Number.isFinite(be) ? be : 6e5)), 1000);
}
// ...&erupt=1: the volcano erupts straight away (without waiting for the dragon to pass)
// ...&riot=60: a riot of that many breaks out in the city (src/world/life/riot.js), near you (or the camera)
if (Number(qs.get('riot')) > 0) pendingRiot = { size: Number(qs.get('riot')) };
if (qs.get('erupt')) import('./sim/volcano.js').then(({ erupt }) => sim.world.volcanoes.forEach((v) => erupt(sim, v)));
if (qs.get('shot')) {
  // for screenshots: only the 3D view
  const st = document.createElement('style');
  st.textContent = 'body > *:not(#view):not(#mask) { display: none !important } #mask > *:not(canvas) { display: none !important } .lil-gui { display: none !important }';
  document.head.appendChild(st);
}
// ...&deploy=camp: put down at that place (its deploy point), walking
if (qs.get('deploy') && scene.zones?.[qs.get('deploy')]?.deploy) deploy(qs.get('deploy'));
if (qs.get('walk')) {
  const at = (qs.get('at') ?? '').split(',').map(Number);
  if (at.length >= 3 && at.every(Number.isFinite)) sim.spawn = { p: [at[0], at[1], at[2]], yaw: ((at[3] ?? 0) * Math.PI) / 180 };
  startWalk();
  if (at.length >= 5) walk.pitch = (at[4] * Math.PI) / 180;
  if (qs.get('lamp') === '0') walk.lampOn = false;
  // ...&mask=off (or a step of putting it on: &mask=0.5), &tool=rifle, &aim=1 (up to the eye), &hud=1 (the view
  // as you see it, without the start card: for stills)
  if (qs.get('mask')) {
    const k = qs.get('mask') === 'off' ? 0 : Math.max(0, Math.min(1, Number(qs.get('mask'))));
    walk.maskK = Number.isFinite(k) ? k : 0;
    walk.maskOn = walk.maskK > 0.5;
    walk.sealed = walk.maskK >= 1;
  }
  if (qs.get('tool')) walk.tool = qs.get('tool');
  if (qs.get('aim')) {
    walk.aiming = true;
    walk.aimK = 1;
    walk.gunUp = 1;
  }
  if (qs.get('hud')) {
    walk.el.start.hidden = true;
    const st = document.createElement('style');
    st.textContent = '.lil-gui, #inspect, #toolhint { display: none !important }';
    document.head.appendChild(st);
  }
  if (qs.get('freeze')) state.running = false; // a still: everything where it starts
}
// ...&advance=60: the scene as it is a minute on (the fine detail round the walk-in spot with it)
// ...&strike=x,z: a lightning strike there as the scene starts (sim/lightning.js); &holdbolt=1 keeps its bolt drawn (a still)
if (qs.get('holdbolt')) view.boltHold = true;
if (qs.get('strike')) {
  const [x, z] = qs.get('strike').split(',').map(Number);
  const { strike } = await import('./sim/lightning.js');
  strike(sim, Number.isFinite(x) && Number.isFinite(z) ? [x, z] : null);
}
if (Number(qs.get('advance')) > 0) {
  // (a blast in the link goes off first: the scene is then the aftermath)
  const bl = (qs.get('blast') ?? '').split(',').map(Number);
  if (bl.length >= 3 && bl.slice(0, 3).every(Number.isFinite)) {
    const { explode } = await import('./sim/explosions.js');
    explode(sim, bl.slice(0, 3), Number.isFinite(bl[3]) ? bl[3] : 6e5);
  }
  const sp = sim.spawn.p;
  const eye = [sp[0], (sp[1] ?? 0) + 1.7, sp[2]];
  for (let t = 0; t < Number(qs.get('advance')); t += 0.5) {
    sim.advance(0.5);
    sim.patches?.update(eye, 1e9);
  }
}
}
await applyQuery(qs);
loadMark('query');
// F2 (ui/settings.js info; F1 before PLAN3 DN): show / hide the information pane (the scene, its description and the figures).
// F1 (help, rebindable): the help over the page (ui/helpOverlay.js, help.html) on the topic for where you are:
// the controls when walking, else the editor's mode (the Movie's with its panel up).
const helpOverlay = createHelpOverlay({
  onScene: async (search) => {
    if (!(await openPage(search))) location.href = './index.html' + search;
  },
});
const helpTopic = () => helpTopicFor({ mode: editor.mode, walking: walk.active, movie: document.getElementById('moviePanel')?.hidden === false });
/** What the page sets on its editor (again when the editor replaces Play's shell: openEditor). */
function editorWired() {
  editor.onHelp = () => helpOverlay.open(helpTopic());
}
editorWired();
window.addEventListener('keydown', (e) => {
  const is = (id) => settings.controls.keys[id]?.includes(e.code) || e.code === canonical(id);
  if (e.repeat || input.capture || (!/^Fd+$/.test(e.code) && e.target?.closest?.('input, textarea, select, [contenteditable]'))) return;
  if (is('help')) {
    e.preventDefault();
    helpOverlay.toggle(helpTopic());
  } else if (e.code === 'KeyK' && !walk.active && !e.ctrlKey && !e.metaKey && !e.altKey && timePane.host.shown()) {
    // (the time pane, FEAT-301: K in Play and Edit world, not walking (the walk's K); its ⏱ button too)
    e.preventDefault();
    timePane.toggle();
  } else if (is('info')) {
    e.preventDefault();
    document.getElementById('hud').classList.toggle('shown');
  }
});
updateToolHint();
editor.setMode('play');
document.body.dataset.mode ||= editor.mode; // (already in Play: setMode had nothing to change)
// ...&mode=edit / rig / camp / terrain / story / groups (&group=<id>) / objects (&object=<id>) (and the old pages' scenarios: the rig, the drone camp)
{
  const m = qs.get('mode') ?? pageMode(qs.get('scenario'));
  if (['edit', 'rig', 'camp', 'terrain', 'story', 'groups', 'objects'].includes(m)) editor.setMode(m, m === 'groups' ? qs.get('group') ?? undefined : m === 'objects' ? qs.get('object') ?? undefined : undefined);
}
/**
 * The intro movie (?scenario=intro; the Movie panel's ▶ Play intro): the game's opening, played by
 * the engine (cinema/filmPlayer.js); at its end, or skipped (Esc), you walk from where you woke.
 */
let intro = null;
/** opts: { skippable (false: a story's movie that cannot be skipped), onEnd(how: 'ended' | 'skipped') } */
function playIntro(opts = {}) {
  if (!isFilm(scene)) return null;
  if (walk.active) walk.exit();
  intro = new FilmPlayer({
    scene,
    view,
    zones: zonesApi,
    activateZone: (name) => activateZone(name),
    weatherHere: () => settingsNow(),
    syncWeather: () => syncWeather(),
    prebuild: (name) => scene.zones?.[name] && !zoneSims[name] && name !== scene.zone && wantBuilt(name, 4000),
    dialogueBox,
    startWalk: (h) => {
      // (a film that ends on the place as it is, no walk: the kraken's, its hand-over walk: false)
      if (h?.walk === false) return;
      if (h?.p) sim.spawn = { p: h.p.slice(), yaw: h.yaw ?? 0 };
      startWalk();
      walk.say(filmEndTitle(scene), 4);
    },
    held: () => loading.busy,
    ready: () => figuresStatus().ready,
    // (the figures still coming: their sculpt out and its workers heard from lately; a stalled one does not hold the film)
    busy: () => figuresBusy(),
    onEnd: () => {
      const P = intro;
      intro = null;
      opts.onEnd?.(P?.skipped ? 'skipped' : 'ended');
    },
    skippable: opts.skippable,
    // (the office movie: the same player with its own director and script, cinema/films.js OFFICE_FILM)
  }, filmOf(scene)).start();
  return intro;
}
if (isFilm(scene) && !['edit', 'rig', 'camp', 'terrain', 'story', 'groups', 'objects'].includes(qs.get('mode'))) {
  playIntro();
  // ...&beat=kraken: from a beat (its own setup: our ship carried there, the weather, the cast)
  // (&beatAt=20: that far into it)
  if (qs.get('beat')) intro?.jump(qs.get('beat'), Number(qs.get('beatAt')) || 0);
}
// (the kept relief atlas in before the first frame paints it afresh: a moment at most)
await Promise.race([patternsKept, new Promise((r) => setTimeout(r, 800))]);
requestAnimationFrame(frame);
// (the loading screen held, the world with it, till the scene is all in: its programs compiled in
// the background meanwhile, render/asyncCompile.js; at most SETTLE_MAX_S)
loading
  .run(t('load.title'), [
    [t('load.bake'), () => bakePBR(view.pbrRenderer, presetOf(view.quality.level).tex).catch(() => {}).then(() => loadMark('bake')), 1],
    [t('load.settle'), () => settleScene(), 3],
  ])
  .catch(() => loading.hide());

/**
 * Whether the full figures are drawn yet (for a still or a check: until they are, the people are the
 * low-poly stand-ins, render/crowdFigures.js): the soldiers' and townsfolk's (render/enemies.js:
 * loading, op) and each crew's or yard's (render/frigateCrew.js CrewDrawing: loading, A). ready:
 * nothing still loading. A slow machine takes long (their sculpt is in workers, but their results
 * wait for the page's main thread): wait on this rather than on a fixed time.
 */
function figuresStatus() {
  const E = view.enemies;
  const crews = [];
  view.scene.traverseVisible((o) => {
    const c = o.userData?.crew;
    if (c && 'A' in c) crews.push({ name: o.name, loading: !!c.loading && !c.A, ready: crewReady(c), lo: !!c.A?.lo, ms: c.times });
  });
  // (a crew or the people not yet loading because they have not been asked yet are not ready either)
  // (no one to draw yet, loaded or not loading: ready. A scene opened in the same page after one with
  // people (the showcase: main.js openPage) has them loaded, opLoading left on; its own people come
  // with its first step, which waits on this: it waited the full SETTLE_FIGS_S for nothing)
  // (and the bare body under clothes by patterns, where anyone wears them: render/enemies.js anatNeeded; a robe was the outfit's cone till then)
  const people = { loading: !!E.opLoading && !E.op, ready: E.opNeeded ? !!E.op && (!E.anatNeeded || anatReady()) : !E.opLoading || !!E.op, lo: !!E.op?.lo, anat: E.anatNeeded ? anatReady() : null, ms: E.opTimes };
  // (what the figures' sculpt still waits on: each part out, how long, how long its worker has been silent; the
  // workers given up and tried again (operator/rig.js SCULPT_WATCH); none: the compile then (ms.compiled))
  const sc = sculptStatus();
  if (sc.pending.length || sc.restarts || sc.onPage) people.sculpt = sc;
  if (people.loading) people.waiting = sc.pending.length ? 'sculpt: ' + sc.pending.map((p) => `${p.part} ${p.where} ${Math.round(p.p * 100)}% (${p.quiet} s quiet)`).join(', ') : E.opTimes?.loaded != null ? 'their program compiling' : 'the sculpt to start';
  // (and no program still compiling in the background: its meshes drawn plain till then, render/asyncCompile.js)
  // (and the world's surface meshed, every program in: render/sceneReady.js)
  // (and the library files its things are drawn from: the kraken's, the dolphins' and the whale's, FEAT-200)
  // (each term named: what a scene said ready with files: false still waits on, waiting: ['seaLife', …])
  const fileTerms = [
    ['cover', coverFilesReady(sim?.world)],
    ['kraken', view.kraken?.filesReady?.(sim?.world) ?? true],
    ['cetaceans', view.cetaceans?.filesReady?.(sim?.world) ?? true],
    ['subs', view.subs?.filesReady?.(sim?.world) ?? true],
    ['props', view.props?.filesReady?.() ?? true],
    ['floats', view.floats?.filesReady?.() ?? true],
    ['dogs', view.dogs?.filesReady?.(sim?.world) ?? true],
    ['animals', view.animals?.filesReady?.(sim?.world) ?? true],
    ['phoenixes', view.phoenixes?.filesReady?.(sim?.world) ?? true],
    ['giantSpiders', view.giantSpiders?.filesReady?.(sim?.world) ?? true],
    ['seaLife', view.seaLife?.filesReady?.(sim?.world) ?? true],
    ['insects', view.insectsR?.filesReady?.(sim?.world) ?? true],
    ['swarms', view.swarms?.filesReady?.(sim?.world) ?? true],
    ['apes', view.apes?.filesReady?.(sim?.world) ?? true],
    ['monkeys', view.monkeys?.filesReady?.(sim?.world) ?? true],
    ['dragons', view.dragons?.filesReady?.(sim?.world) ?? true],
    ['city', cityFilesReady(scene)],
    ['objects', sceneEntriesReady(scene)],
    ['shapes', fileShapesSettled()],
  ];
  const waiting = fileTerms.filter(([, ok]) => !ok).map(([n]) => n);
  const files = { ready: !waiting.length, waiting };
  // (and what those terms wait on: each figure asked for and not in, each cetacean look and its stage, each file read
  // out and its stage ('store': this browser's 📦 library asked; 'fetch': the project's file), seconds out)
  const pending = waiting.length ? [...figuresPending().map((f) => `figure ${f.id} ${f.s} s`), ...cetaceanLooksPending().map((c) => `${c.kind} look: ${c.stage} ${c.s} s`), ...fileReadsPending().map((f) => `${f.file}: ${f.stage} ${f.s} s`)] : [];
  const all = sceneStatus({ figures: { ready: people.ready && crews.every((c) => c.ready) }, asyncCompile: view.asyncCompile, surface: view.surface, files });
  return { ready: all.ready, people, crews, figures: all.figures, compiling: all.compiling, surface: all.surface, files: all.files, ...(waiting.length ? { filesWaiting: waiting, filesPending: pending } : {}) };
}

/** Whether the figures are still coming (not in, their sculpt's parts out with a worker heard from in the last 20 s): the film's start holds on (cinema/filmHold.js busyMax). */
function figuresBusy() {
  const s = figuresStatus();
  if (s.ready) return false;
  const sc = sculptStatus();
  return (s.people.loading || s.people.anat === false || s.crews.some((c) => c.loading)) && (sc.pending.length === 0 || sc.pending.some((p) => p.quiet < 20));
}

/** The load's phases seen from the frame (ui/loadTimes.js): the first frame, the surface, the programs, the figures. */
function loadWatch() {
  loadMark('firstFrame');
  if (!loadHas('surface') && (!view.surface || !view.surface.visible || view.surface.ready)) loadMark('surface');
  if (!loadHas('programs') && (!view.asyncCompile || view.asyncCompile.idle(1500))) loadMark('programs', { programsAt: view.renderer.info.programs?.length ?? null });
  if (!loadHas('figures') && figuresStatus().people.ready) loadMark('figures');
}
/** The scene all in (figuresStatus: the figures, the world's surface, every program compiled): for captures and the loading screen. */
/**
 * The scene's readiness (window.fire.sceneReady, the loading screen): once it has been ready for a world it stays so
 * (readyNow: as it is this moment). Things first drawn later (insects come out, trees come into view, a stand-in made
 * again) compile their programs then, and the scene said ready, then not, then ready again: a capture or the films'
 * hold taking that for a scene still loading (PLAN3 GW).
 */
// (and not before the view has drawn this world: nothing drawn, no program is new, and the programs' idle said
// ready before her first frame; latched so, the submarine scene stayed ready while all she is made of compiled after)
const READY_SEEN = new WeakSet();
const FRAME_AT = new WeakMap(); // world -> the renderer's frame when first asked about it
const sceneReady = () => {
  const s = figuresStatus();
  const w = sim?.world;
  const f = view.renderer?.info?.render?.frame ?? 0;
  if (w && !FRAME_AT.has(w)) FRAME_AT.set(w, f);
  // (the world held still: a stage mode (objects, rig, camp: editor.js STAGE_MODES) or the showcase over it; nothing draws it, the stage is what is seen)
  const drawn = !w || view.paused || f - FRAME_AT.get(w) >= 2;
  const now = s.ready && drawn;
  if (now && w) READY_SEEN.add(w);
  return { ...s, drawn, readyNow: now, ready: now || (!!w && READY_SEEN.has(w)) };
};
/**
 * The loading screen held till the scene is in: the world's surface meshed and every shader program
 * drawn so far compiled (render/asyncCompile.js: in the background, the frames going on behind the
 * screen), and the full figures, till SETTLE_FIGS_S after the load began (their sculpt and their program
 * take their own time, a minute from a cold program cache on D3D: the stand-ins are drawn till then,
 * render/crowdFigures.js; it was SETTLE_FIGS_S from here, after the bake, PLAN3 GC); at most SETTLE_MAX_S in
 * all (?settle=s).
 * Without the background compile (no KHR_parallel_shader_compile) the frames would stand still
 * compiling: not held then. loading.settled: how it ended (for a capture).
 * The programs it waits for (WP-SHADERCACHE): those of what is drawn on the screen and near only (render/asyncCompile.js
 * idle(ms, true), loadNeeds; src/files/rules/shaderCompile.json load). What is off the screen, far or of a far rung
 * compiles on behind its stand-in after the screen has gone; sceneReady (captures, the films' hold) still waits for all.
 */
const SETTLE_MAX_S = Number(qs.get('settle') ?? 90);
const SETTLE_FIGS_S = 20;
async function settleScene() {
  if (!view.asyncCompile?.stats.on) return null;
  const t0 = performance.now();
  for (;;) {
    const s = sceneReady();
    const el = (performance.now() - t0) / 1000;
    // (the programs of what is on the screen and near: the rest compiles on in the background, WP-SHADERCACHE)
    const nearIn = view.asyncCompile.idle(1500, true);
    const inView = s.ready || (s.figures && s.surface && s.files && s.drawn && nearIn);
    // (the figures waited for till SETTLE_FIGS_S since the load began: ui/loadTimes.js loadStart)
    const enough = s.surface && nearIn && (performance.now() - loadStart()) / 1000 > SETTLE_FIGS_S;
    if (inView || enough || el > SETTLE_MAX_S) {
      loading.settled = { ready: s.ready, near: inView, surface: s.surface, figures: s.people?.ready, compiling: s.compiling, compilingNear: view.asyncCompile.stats.pendingNear, ms: Math.round(el * 1000) };
      loadMark('ready', { programs: view.renderer.info.programs?.length ?? null, compiled: view.asyncCompile.stats.compiled, slowest: view.asyncCompile.stats.slowest.slice(0, 5) });
      return s;
    }
    const n = view.asyncCompile.stats.pendingNear ?? s.compiling;
    loading.progress(loading.at ?? 0.5, n ? t('load.shaders', { n }) : t('load.settle'));
    await new Promise((r) => setTimeout(r, 250));
  }
}

/**
 * Another scene opened in this page, as its link would open it in a page of its own (the showcase,
 * showcase.html, keeps one page and switches scenes in it: the shader programs compiled, the
 * figures' sculpt, the textures and the workers stay; a page load started all of it again). false
 * when it needs a page of its own: another page (the Rig, the camp), a mode (&mode=…), or a film
 * (the intro, the office movie) asked for or running. Resolves once the scene has settled (the
 * loading screen's steps: built, baked, its programs in).
 */
async function openPage(search) {
  const q = new URLSearchParams(search);
  // (a project or a scene file, ?project=…&scene=…&as=…&walk=1: opened in this page by the editor's files, editor/fileMenu.js)
  const fq = sceneFileQuery(q);
  if (fq && !q.get('mode') && !intro && !isFilm(scene)) {
    const s = fq.id;
    const as = ['environment', 'movie', 'edit'].includes(q.get('as')) ? q.get('as') : null;
    // (a film, as with ?scenario=intro: a page of its own)
    const ex = fq.url ? null : (await editor.files.resolveExample(s))?.project;
    if (as === 'movie' || (!as && ex?.start?.as === 'movie')) return false;
    view.paused = false;
    while (loading.busy) await new Promise((r) => setTimeout(r, 100));
    if (gameMenu.isOpen) gameMenu.close();
    const o = { as, ask: false, walk: !!q.get('walk') };
    await (fq.url ? editor.files.openUrl(s, o) : editor.files.openExample(s, o));
    return true;
  }
  const key = q.get('scenario');
  const asked = key ? await SCENES.open(key) : null;
  const S = asked?.scene;
  if (!S || asked.page || pageMode(key) || q.get('mode') || isFilm(S) || intro || isFilm(scene)) return false;
  // (the scene before it still coming in, the warm-up's: it finishes first, its programs kept)
  view.paused = false;
  while (loading.busy) await new Promise((r) => setTimeout(r, 100));
  if (gameMenu.isOpen) gameMenu.close();
  if (walk.active) walk.exit();
  view.paused = false;
  loadReset(); // (its own load measured: ui/loadTimes.js)
  await loading.run(t('load.scene', { name: S.name }), [
    [t('load.world'), async () => editor.open(await sceneOfQuery(q), asked.base ?? asked.id), 4],
    [t('load.bake'), () => bakePBR(view.pbrRenderer, presetOf(view.quality.level).tex).catch(() => {}), 1],
    [t('load.settle'), () => settleScene(), 2],
  ]);
  await applyQuery(q);
  return true;
}
/** The world held still and nothing drawn (the showcase's grid over it), or going again. */
function pausePage(on = true) {
  view.paused = !!on;
  // (its sound held while it is held: the showcase's grid over it; audio/sceneSound.js)
  if (on) sceneSound.hold('paused');
  else if (!document.hidden) sceneSound.release();
  if (!on) last = performance.now();
}
// the page hidden (another tab, minimised): its sound held till it is shown again
document.addEventListener('visibilitychange', () => {
  if (document.hidden) sceneSound.hold('hidden');
  else if (!view.paused || sceneSound.held === 'hidden') sceneSound.release();
});

/**
 * The page let go when the tab goes elsewhere (ui/pageLife.js): kept in Chrome's back/forward
 * cache it held its WebGL context, its workers and its world, and the machine stayed slow. The
 * frame loop stopped, the renderer disposed and its context lost (the GPU's memory freed), the
 * world and its sims dropped; the workers and the sound are ended by pageLife. Back from the
 * cache, the page loads again.
 */
let pageGone = false;
// (the view's GPU context lost, e.g. to TRELLIS on a shared-memory GPU: said over the view, with a Reload)
watchGpuContext();
installPageLife({
  teardown: () => {
    pageGone = true;
    sceneSound.leave('page gone');
    workers.cancel('page gone', { all: true });
    try {
      walk?.active && walk.exit();
    } catch {
      // (going anyway)
    }
    pageTimers.free();
    editor.dispose?.();
    try {
      sim?.dispose?.();
      for (const z of Object.values(zoneSims)) z?.dispose?.();
    } catch {
      // (its GPU buffers go with the device)
    }
    prebuild.reset?.();
    releaseRenderer(view.renderer);
    view.scene.clear();
    view.world = null;
    sim = null;
    zoneSims = {};
    scene = null;
  },
});

// handy for debugging from the console
/**
 * ...&project=suvTrack (an example project: public/examples/scenes/suvTrack/, its start scene; &scene=<a scene
 * of it>), &scene=suvTrack (the example project holding that scene: an old link) or &scene=<address of
 * a .scene.json>, &as=environment|movie|edit (how it starts: the file's own by default), &walk=1 (as a
 * place, walking): a project's scene file opened in the page (editor/fileMenu.js).
 */
if (sceneFileQuery(qs)) {
  const F = editor.files;
  const fq = sceneFileQuery(qs);
  const as = ['environment', 'movie', 'edit'].includes(qs.get('as')) ? qs.get('as') : null;
  const s = fq.id;
  (fq.url ? F.openUrl(s, { as, ask: false, walk: !!qs.get('walk') }) : F.openExample(s, { as, ask: false, walk: !!qs.get('walk') })).catch((e) => toast(`Could not open ${s}: ${e.message}`));
}

window.fire = { areas: { stats: areaStats, marks: zoneMarks, zone: () => scene.zone, list: () => areasNow(), beyond: (x, z) => areaBeyond(x, z), get zoneSims() { return zoneSims; } }, people, sceneSound, get files() { return editor.files; }, get lastBuild() { return lastBuild; }, bakes, figures: figuresStatus, sceneReady, loadTimes, get sim() { return sim; }, view, state, load, scenes: SCENES, get editor() { return editor; }, openEditor, walk, places: { update: updatePlaces, go: goToPlace, prebuild, surround: SURROUND, around: () => surroundNow()?.name ?? null }, get intro() { return intro; }, playIntro, openPage, pausePage, sceneOfQuery, get settling() { return loading.busy; }, followShips: (on = !shipCam.on) => (shipCam.on = !!on), shaderStats: () => shaderStatsReport(view.shaderStats) };
// ...&bench=<shot>&tier=<tier>: the look bench's fixed shot once the scene has settled, held for the shooting script (AAA A0:
// render/lookBench.js, ui/lookBench.js, scripts/lookBench.mjs; window.lookBench.ready)
// (warmWorld: the world run on, the page's loop holding it, `sec` of its time, at most `ms` a call: a fire lit at the start
// with flames, so its light; warmDetail: the detail patches round the shot's camera woken and warmed, at most `ms` a call:
// a lit fire's fine logs and flames, not its coarse pile; each true once done: sim/benchWarm.js, WP-FIREFIX, WP-FIREFIX2)
const benchDetail = () => {
  const P = sim?.patches;
  if (!P) return null;
  P.enabled = state.detail;
  P.reach = lod.bias;
  return P;
};
const warmWorld = (sec, ms) => (benchDetail(), benchWarmWorld(sim, sec, { ms, cam: view.cameraLocal() }));
const warmDetail = (ms = 0) => {
  const P = benchDetail();
  return !P || !state.detail || warmPatches(P, view.cameraLocal(), { ms });
};
// (what the shot was taken with: the world's time, the patches shown and warming, the fire's light; window.lookBench.detail)
const benchInfo = () => ({ worldTime: sim?.world?.time ?? null, shown: sim?.patches?.shown().map((p) => p.type) ?? [], warming: sim?.patches?.warming().map((p) => p.type) ?? [], fireLight: view.fireLight?.intensity ?? null });
if (qs.get('bench')) runBench(parseBench(qs.toString()), { view, state, settingsNow, syncWeather, sceneReady, busy: () => loading.busy, sceneName: () => scene?.name, get editor() { return editor; }, warmWorld, warmDetail, benchInfo });
