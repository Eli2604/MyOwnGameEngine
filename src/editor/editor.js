/**
 * The editor: one page for the whole project, over the one world (the voxel simulation).
 *
 *   Play        the simulation runs: the tools, the walk-in, the squads, fire (src/main.js).
 *   Edit world  the simulation stops at its start; the scene's objects in a list (the outliner),
 *               picked in the view or the list, moved and turned with a gizmo, their parameters
 *               on the right, new ones from a palette, removed, duplicated; undo / redo; the
 *               world's size, voxels, ground and weather. Every change rebuilds the scene.
 *   Rig         the characters and vehicles on a stage of their own (rig/stage.js), picked in its
 *               Object drop-down: the soldier (clips, loadouts, gear, hit zones), a squad (the
 *               fire team in formation), the dragon (acts, wing damage, hit zones), a car, a jet,
 *               a boat (acts, hit parts). The soldier's and dragon's hit zone tables are the ones
 *               the world's hit tests use: edits apply when you play.
 *   Terrain     the world's ground from above (editor/terrainMode.js): its terrain's areas with
 *               handles in the view, brushes (raise, lower, smooth, flatten, noise, paint a
 *               surface, plant vegetation, erase), roads, water; tilted to look at it in 3D.
 *
 * Scenes: files in projects (editor/fileMenu.js: new, open, save, save as, bake; files/project.js: a
 * project is a folder; the built-in scenes are example projects, public/examples/scenes/, opened through
 * File › Open's dialog: editor/openDialog.js), scenes saved in this browser (localStorage), their
 * version history. The
 * drone camp, a world of another scale (a swarm over kilometres of hills), opens as a stage of its
 * own (editor/camp/stage.js).
 *
 * main.js gives the context (ctx): the view, the scene and the simulation, load / restart, the
 * Play GUI, and the walk-through.
 */
import * as THREE from 'three';
import GUI from 'lil-gui';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { MODELS, defaultParams } from '../models/index.js';
import { onPathKind, linkToPath, followPaths } from '../world/gen/terrain/pathStructures.js';
import { followCity } from '../world/gen/city/cityFollow.js';
import { TREE_OBJECTS } from '../models/treeObjects.js';
import { MATERIAL_NAMES } from '../sim/materials.js';
import { cloneScene, pageScenes } from '../files/sceneKeys.js';
import { defaultWeather, EXPOSURES, VARY, INSIDE_AIR, exposureOf, WATER_SETTINGS } from '../sim/weather.js';
import { skyFolder } from '../skyGui.js';
import { rigTargetFor, RIG_TYPES, RIG_BUTTON, RIG_OBJECTS } from '../rig/objects.js';
import { rigAskedByUrl } from '../rig/rigItems.js';
import { TopBar, moduleOf } from './topBar.js';
import { SceneStartsBar } from './sceneStartsBar.js';
import { gpuViewGroups, reloadUrl } from './gpuMenu.js';
import { ensureLibrary, saveLibrary, describeAgent, renameAgent, deleteAgent, loadRigAgent, saveRigAgent, agentToMan, KIND_GROUPS, loadAnimSets } from '../ai/agents.js';
// the 👥 Groups module (ai/groups.js, src/editor/groups/): named groups of agents, placed as one object (library/models/agentGroup.json)
import { newGroup as createGroup, putGroup } from '../ai/groups.js';
import { adoptCityFlows } from '../ai/groupFlowPresets.js';
import { ensureGroups, saveGroups, describeGroup, renameGroup, deleteGroup, loadGroupSel, saveGroupSel, groupObject, groupParams, GROUP_KINDS } from '../ai/groups.js';
import { recordToPose, poseToRecord, applyRecord } from './gizmoPose.js';
import { flattenObjects, toLocal, isPlace, kidsOf, uniquifyPlaces, placeKeys } from '../models/composite.js';
import { TerrainEditing } from './terrainPanel.js';
import { TerrainMode } from './terrainMode.js';
import { sceneAreaList } from '../ai/placeAreas.js';
import { toWorldAreas } from '../ai/placeConvert.js';
import { PatrolEditing } from './patrolPanel.js';
import { CableTool } from './cableTool.js';
import { LightTool } from './lightTool.js';
import { LightMarkers } from './lightMarkers.js';
import { lightParamFolders } from './lightPanel.js';
import { cableFolder } from './cablePanel.js';
import { CurveMarkers, curveFolder } from './curveMarkers.js';
import { resolveCableSources } from '../objects/cableSources.js';
import { CinemaEditing } from './cinemaPanel.js';
import { SceneAnimPanel } from './sceneAnimPanel.js';
import { LogicPanel } from './logicPanel.js';
import { RoutingPanel } from './routingPanel.js';
import { squadFolders, guardFolders, remember } from './settingsPanel.js';
import { getEntry, onRegistered, libraryEntries } from '../objects/modelLibrary.js';
import { buildingRig } from '../models/buildingFile.js';
// the 📦 Objects module (src/objects/): the model library's objects, designed, imported, scanned, from photos
import { importedParams, entryFor, rigAnimalParams } from '../models/importedObject.js';
import { stampAirportStation } from '../world/transport/routes/transitRoutes.js';
import { lookedId, coatPlacement, objectTack } from '../objects/objectLooks.js';
import { modelStore } from '../objects/modelStore.js';
import { fileParamsFolder } from './fileParamsPanel.js';
import { SceneFiles } from './fileMenu.js';
import { LibraryFileMenu, kindOfModule } from './libraryFileMenu.js';
import { SceneVersions } from './versions.js';
import { openOverlay } from '../ui/overlay.js';
import { routeToggleButton } from '../ui/routeToggle.js';
import { Owned } from '../render/rendererSet.js';
import { disposeEditorStage, stageGpu } from '../render/stage.js';
import { el } from '../ui/dom.js';
import { registerPane, paneKey } from '../ui/panes.js';
import { openContextMenu } from '../ui/contextMenu.js';
import { mountTree, treeTools, foldHeadings, rememberFolders } from '../ui/tree.js';
import { AnnotationsUi } from './annotationsUi.js';
import { stripUids } from './annotations.js';
import { askText, askConfirm, notify } from '../ui/dialogs.js';
import { DUPLICATE_LABEL, DUPLICATE_KEY } from '../files/duplicate.js';
import { CoatBrush } from './coatBrush.js';
import { VertexPaintBrush } from './vertexPaintBrush.js';
import { kitSnapOf, snapRecord } from '../objects/vertexPaint.js';
import { FOCUS_RULES, focusView, liveBounds, boxMiddle, peopleOf } from './focusFrame.js';
// (a creature or a person by its species and name in the list, the kind filter; its gaits played here: FEAT-294)
import { objectNames, objectKind, OBJECT_KINDS } from './objectNames.js';
import { gaitsOf, startPreview, creaturesOf } from './creatureGaits.js';
import { clipsFor } from '../rig/beastClips.js';

const STORE = 'fireEditor.scenes';
/** The Rig's and the Story's selections (the top bar's modules), kept in this browser. */
const RIG_KEY = 'fireEditor.rigObject';
const STORY_KEY = 'fireEditor.storyline';
const OBJECT_KEY = 'fireEditor.object';
const keep = (k, v) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* (no storage: for this page only) */
  }
};
const remembered = (k, dflt, ok = () => true) => {
  try {
    const v = localStorage.getItem(k);
    return v != null && ok(v) ? v : dflt;
  } catch {
    return dflt;
  }
};
/** A rig object's name in the bar (its label without what is in brackets). */
const rigLabel = (kind) => (RIG_OBJECTS.find((o) => o.kind === kind)?.label ?? kind).replace(/ \(.*\)$/, '');
/** The scene object (models/index.js) that puts a rig object into a world: RIG_TYPES the other way round. */
/** The editor's modes shown on a stage of their own (the world paused behind it). */
const STAGE_MODES = ['rig', 'camp', 'story', 'groups', 'objects', 'vehicles'];
export const RIG_PLACE = { human: 'enemy', squad: 'squad', dragon: 'dragon', car: 'car', jet: 'jet', boat: 'motorBoat', jetFlight: 'jetFlight', helicopter: 'helicopter', rowBoat: 'rowBoat' };
/** Objects that are characters (no voxels of their own): rigged figures, shown in the rig. */
const CHARACTERS = { squad: 'human', enemy: 'human', campPatrol: 'human', dragon: 'dragon' };
// no voxels either: a whirlpool, a wind hose, a jet (sim/stirrers.js) are picked within 3 m
const STIRRERS = { waterVortex: 1, windHose: 1, windJet: 1 };
/** The palette, by kind (a model not named here goes under Other). */
export const GROUPS = [
  ['Cover & buildings', ['wall', 'crate', 'deck', 'rope', 'fence', 'house', 'hallway', 'veranda', 'church', 'shipSection']],
  ['Characters', ['squad', 'enemy', 'dragon']],
  ['Fire & fuel', ['woodPile', 'candle', 'candelabra', 'torch', 'burner', 'metalBar', 'gasCylinder']],
  ['Vehicles', ['car', 'motorcycle', 'helicopter', 'rowBoat', 'motorBoat', 'sailBoat', 'canoe']],
  // boats on voyages from harbour to harbour, and what their crews find ashore (library/models/voyage.json, src/world/transport/sea/voyages.js)
  ['Voyages', ['voyage', 'tavern', 'campSite']],
  ['Furniture & props', ['couch', 'livingRoom', 'sideTable', 'teaCup', 'clothesline', 'statue', 'scannedProp', 'spiderWeb']],
  // cloth placed in scenes (library/models/curtain.json, tent.json …: the cloth works; PLAN3 EX): parted, drawn aside, cut and torn (sim/lines.js, sim/clothCut.js)
  ['Cloth & canvas', ['curtain', 'tent', 'marketStall', 'banner', 'flag', 'tarpaulin', 'clothWalker']],
  ['Nature', ['tree', 'grass', 'hedge', 'deadWood', 'volcano', 'terrain', 'beach']],
  // every kind of tree as an object of its own (models/treeObjects.js: oak, willow, pine, birch, ...)
  ['Trees', Object.keys(TREE_OBJECTS)],
  ['Water & air', ['waterVortex', 'windHose', 'windJet', 'mill']],
  // the water works (their model files, library/models/; FEAT-325): what pours, jets, feeds and holds water, each with its flow, speed
  // and times; the water paths they take it from are the terrain's (Terrain › Polyline › 〰 River)
  ['Water', ['spout', 'hoseJet', 'flume', 'cistern', 'sluice', 'waterWheel', 'tipFrame', 'weir', 'canalLock', 'culvert']],
  ['Camp & power', ['droneCamp', 'solarPark', 'windTurbine', 'campPatrol', 'campIsland']],
  ['Military base', ['hqBuilding', 'barracks', 'helipad', 'guardPost', 'blastWall', 'road', 'commandPost']],
  ['Places', ['carrier', 'island', 'fantasyLand', 'castle', 'castleCourt', 'greatHall', 'temple', 'signpost', 'landingStage', 'seaColossus', 'causeway', 'waystone', 'catacombs', 'cryptChapel', 'carrierDeck', 'carrierBelow', 'jet', 'spaceship']],
  // objects of objects (models/composite.js): a group to move things as one; a place inside an object or a world
  ['Groups & rooms', ['group', 'place']],
  // lights placed in a scene (library/models/light.json; request 2026-12-15) and flood lights (library/models/floodLight.json)
  ['Lights', ['light', 'floodLight']],
  // film cameras for an in-game movie (library/models/camera.json; the 🎬 Movie panel: editor/cinemaPanel.js)
  ['Cinema', ['camera']],
  // the Port city world's terminal and highway (library/models/*.json; the coast's numbers src/files/coastFile.js: the Port city's file)
  ['Port & highway', ['containerBlock', 'containerShip', 'railWagons', 'terminalGate', 'terminalBuilding', 'lightMast', 'crashBarrier', 'roadBridge', 'signGantry', 'portLand']],
  // the railway between the Port city and Eastgate (library/models/rail*.json: src/world/transport/rail/line.js)
  ['Railway', ['railTrack', 'railStation', 'railBridge', 'levelCrossing', 'railTrain']],
];

/** The outliner's branches (PLAN3 FY), in order: [name, icon]; an object's: outlinerCategory(ob). */
export const OUTLINER_CATS = [['World & ground', '⛰'], ['People', '🧍'], ['Animals', '🐾'], ['Groups', '👥'], ['Lights', '💡'], ['Cameras & film', '🎥'], ['Places & rooms', '⌂'], ['Imported', '📦'], ...GROUPS.map(([t]) => [t, '▦']), ['Other', '▦']];
const LIGHT_TYPES = new Set(['light', 'floodLight', 'torch', 'candle', 'candelabra', 'lightMast', 'burner']);
const GROUND_TYPES = new Set(['terrain', 'beach', 'volcano', 'portLand', 'island', 'fantasyLand']);
/** The outliner's branch of a scene object: its ground, people, groups, lights, cameras, places, or its kind's palette heading. */
export function outlinerCategory(ob) {
  if (isPlace(ob) || ob.type === 'place') return 'Places & rooms';
  if (ob.type === 'agentGroup' || ob.type === 'group') return 'Groups';
  if (CHARACTERS[ob.type] || ob.type === 'campPatrol' || ob.type === 'cavalry' || ob.type === 'actor') return 'People';
  if (ob.type === 'animal' || ob.type === 'dog') return 'Animals';
  if (LIGHT_TYPES.has(ob.type)) return 'Lights';
  if (ob.type === 'camera') return 'Cameras & film';
  if (GROUND_TYPES.has(ob.type)) return 'World & ground';
  if (ob.type === 'imported') return 'Imported';
  return GROUPS.find(([, ks]) => ks.includes(ob.type))?.[0] ?? 'Other';
}

const store = {
  all() {
    try {
      return JSON.parse(localStorage.getItem(STORE) ?? '{}') ?? {};
    } catch {
      return {};
    }
  },
  put(name, desc) {
    try {
      const a = store.all();
      a[name] = desc;
      localStorage.setItem(STORE, JSON.stringify(a));
      return true;
    } catch {
      return false;
    }
  },
  drop(name) {
    try {
      const a = store.all();
      delete a[name];
      localStorage.setItem(STORE, JSON.stringify(a));
    } catch {
      /* nothing kept */
    }
  },
};
/** A scene as it is saved: its description without what the simulation added. */
function sceneJson(scene, weather) {
  const s = JSON.parse(JSON.stringify({ ...scene, weather }));
  delete s.voxelScale;
  return s;
}

/**
 * A scene as undo keeps it: the text of JSON.stringify(sceneJson(scene, weather)), in one pass (the
 * three passes of that over the Port city, its objects twice, took a good part of an undo).
 */
function sceneText(scene, weather) {
  return JSON.stringify({ ...scene, weather, voxelScale: undefined });
}

/** Metres, without trailing zeros (4.2, 36, 0.05). */
const metres = (v) => String(Math.round(v * 100) / 100);
const WHERE = { outdoor: 'Outdoors', indoor: 'Indoors', underground: 'Underground', sealed: 'Sealed' };

/**
 * What the places list says of a place of a world: where it is (exposureOf: outdoors, indoors,
 * underground, a sealed cabin), its size (width × depth × height, m), its voxels (cm), and a
 * tooltip with all of it and where it sits in the world.
 */
export function placeFacts(z) {
  const exp = exposureOf(z);
  const [sx, sy, sz] = z.world.size;
  const h = z.world.h;
  const cm = Math.round(h * 1000) / 10;
  const cells = z.world.size.map((v) => Math.round(v / h));
  const at = z.origin ? `At ${z.origin.map(metres).join(', ')} m in the world` : z.box ? `Shown at ${z.box.map(metres).join(', ')} m (schematic: it lies inside or under another place)` : 'Not placed in the world';
  return {
    where: WHERE[exp],
    size: `${metres(sx)} × ${metres(sz)} × ${metres(sy)} m`,
    voxels: `${cm} cm voxels`,
    title: [z.name, EXPOSURES[exp], `${metres(sx)} m wide × ${metres(sz)} m deep × ${metres(sy)} m high`, `Voxels of ${cm} cm (${cells.join(' × ')} cells)`, at, 'Click: go there'].join('\n'),
  };
}

/**
 * The Rig's object the page's address asks for (rig/stage.js reads ?obj=, ?dragon, ?phoenix, ?tab=dragon|phoenix|heli,
 * ?pick=<a value of its Object list>), or null. WP-ANIMALEYES: ?pick= too, else the Rig's selection kept in this browser
 * was put over the pick once the stage was up (?pick=cr:gorilla opened Soldier 1: a creature's stand-in is no agent the
 * agent panel keeps, as a species' is).
 */
function urlRigKind() {
  // (WP-RIGCLOSEUP: the logic pure, in rig/rigItems.js rigAskedByUrl, so a test reads it without a page)
  return rigAskedByUrl(location.search);
}

export class Editor {
  constructor(ctx) {
    this.ctx = ctx;
    // the editor's timers and listeners on the page, its panels' too: let go together (dispose; render/rendererSet.js Owned)
    this.life = new Owned();
    // (the editor's one stage, render/stage.js: made when a module's view first needs it, freed with the editor)
    this.life.own({ dispose: () => disposeEditorStage() });
    this.mode = 'play';
    this.sel = -1;
    this.undo = [];
    this.redo = [];
    this.versions = new SceneVersions(); // the scene's version history (editor/versions.js)
    this.stages = {};
    // the scene as a file: new, open, save, save as, bake, how it starts (editor/fileMenu.js)
    this.files = new SceneFiles(this);
    // (the agents', groups', objects' and stories' files: their File menus, the Open dialog, a file dropped: PLAN3 FW)
    this.libraryFiles = new LibraryFileMenu(this);
    this.buildUi();
    // the scene's starts in the sub navigation: 🔥 Fire at start, 🪂 Deploy here, 📍 Walk-in start, each dropped in the
    // screen (editor/sceneStartsBar.js, FEAT-380); made before the Terrain mode and the patrols, so its click comes first
    this.starts = new SceneStartsBar(this);
    // the gizmo: moves (on the ground plane, and up) and turns (about the vertical) a stand-in
    // for the selected object; the scene is rebuilt when you let go
    const v = ctx.view;
    this.pivot = new THREE.Object3D();
    v.root.add(this.pivot);
    this.gizmo = new TransformControls(v.camera, v.renderer.domElement);
    this.gizmo.setSize(0.9);
    this.gizmo.attach(this.pivot);
    this.gizmoHelper = this.gizmo.getHelper();
    v.scene.add(this.gizmoHelper);
    this.gizmo.enabled = false;
    this.gizmoHelper.visible = false;
    this.gizmo.addEventListener('dragging-changed', (e) => {
      v.controls.enabled = !e.value;
      this.dragging = e.value;
      // where the drag began: a height is only written when the object went up or down
      if (e.value) this.dragStart = this.pivotPose();
      else this.applyGizmo();
    });
    this.box = new THREE.Box3Helper(new THREE.Box3(), 0xffb347);
    this.box.visible = false;
    v.root.add(this.box);
    // a terrain's areas: their outlines, the gizmo on the picked one, their panel (editor/terrainPanel.js)
    this.terrain = new TerrainEditing(this);
    // a squad's patrol path and area: drawn on the ground, their handles, their panel (editor/patrolPanel.js)
    this.patrol = new PatrolEditing(this);
    // the 🔌 Cable tool: one path picker for point, attach, curve, edges and surface nodes (editor/cableTool.js, FEAT-394..398)
    this.cable = new CableTool(this);
    // the 💡 Light button (placing a light) and every light's icon (click, move, aim, cone: editor/lightTool.js, lightMarkers.js; WP-LIGHTUX)
    this.lightTool = new LightTool(this);
    this.lights = new LightMarkers(this);
    // the scene's curves (no voxels): drawn, picked by their line, their points' handles dragged (editor/curveMarkers.js, WP-CABLES3)
    this.curves = new CurveMarkers(this);
    // film cameras: drawn with their view and path, their lens and keys, the movie (editor/cinemaPanel.js)
    this.cinema = new CinemaEditing(this);
    // the Terrain mode: the ground from above, its areas, brushes and roads (editor/terrainMode.js)
    this.terrainMode = new TerrainMode(this);
    // the coating brush on a placed object (🌿 Ivy, 🪨 Boulders only where brushed: editor/coatBrush.js, FEAT-326)
    this.coatBrush = new CoatBrush(this);
    // the vertex paint brush on a placed copy (moss, dirt, damp, soot on its own vertices: editor/vertexPaintBrush.js, FEAT-367)
    this.vpaintBrush = new VertexPaintBrush(this);
    // notes pinned in the world for you and the assistant: the 📌 Note tool, their list, their pins (editor/annotationsUi.js; PLAN3 FN)
    this.annotations = new AnnotationsUi(this);
    // picking in the view (a click without a drag, so orbiting still works)
    const cv = v.renderer.domElement;
    cv.addEventListener('pointerdown', (e) => {
      if (this.mode === 'edit' && e.button === 0) this.down = [e.clientX, e.clientY];
    });
    cv.addEventListener('pointerup', (e) => {
      if (this.mode !== 'edit' || e.button !== 0 || !this.down || this.dragging) return;
      const moved = Math.hypot(e.clientX - this.down[0], e.clientY - this.down[1]);
      this.down = null;
      if (moved > 5 || this.gizmo.dragging || this.gizmo.axis) return;
      this.clickView(e);
    });
    window.addEventListener('keydown', (e) => this.key(e));
    // the model library (PLAN2 L): its entries known to the world once read from this browser; a
    // scene with imported objects is built again when they come in (or change in the object editor)
    let again = 0;
    onRegistered(() => {
      if (!flattenObjects(this.ctx.scene?.objects ?? []).some((q) => q.node.type === 'imported')) return;
      clearTimeout(again);
      again = setTimeout(() => this.rebuild(), 60);
    });
    // (then the project's own objects, public/library/objects/: their entries put in this browser's library
    // when newer; their files fetched when one is first needed: objects/modelStore.js files)
    this.projectLibraryReady = modelStore()
      .loadIntoRegistry()
      .then(() => import('../objects/projectLibrary.js'))
      .then(({ loadProjectLibrary }) => loadProjectLibrary(modelStore()))
      .then((r) => (r.loaded.length && console.info(`📦 project objects: ${r.loaded.length} entries in (${r.kept.length} kept)`), r))
      .catch((e) => (console.warn('model library', e), null));
  }

  /** The model library (editor/modelLibraryUi.js): pick one to place, import 3D files, set them up. */
  async openLibrary() {
    const { openModelLibrary } = await import('./modelLibraryUi.js');
    openModelLibrary({ groups: GROUPS, onPlace: (type, params) => this.placeFromLibrary(type, params), onOpenObjects: (id) => (id ? this.selectObject(id) : this.openModule('objects')) });
  }
  /** The object editor for an imported object's model. */
  async editModel(id) {
    const e = getEntry(id) ?? (await modelStore().get(id));
    if (!e) return notify('This model is not in the library of this browser.', { error: true });
    const { openObjectEditor } = await import('./modelLibraryUi.js');
    openObjectEditor(e, { onPlace: (type, params) => this.placeFromLibrary(type, params) });
  }
  placeFromLibrary(type, params) {
    if (this.mode !== 'edit') this.setMode('edit');
    this.startPlacing(type, params);
  }

  /* ---------------- UI ---------------- */
  /**
   * The top bar in two levels (editor/topBar.js): the modules (🌍 Scene, 🦴 Rig, 📖 Story), each
   * with what is selected in it and its picker (▾); below, the active module's tools.
   */
  buildUi() {
    const T = (this.topBar = new TopBar({
      onModule: (k) => this.openModule(k),
      onPick: (k, at) => this.toggleMenu(this.menu.hidden || this.menuFor !== k, k, at),
      onMode: (m) => this.setMode(m),
      onHelp: () => this.onHelp?.(), // (main.js: the help over the page, on this mode's topic)
      onUndo: () => this.doUndo(),
      onRedo: () => this.doRedo(),
      // the renderer's switch for the world's view and the editor's stage (WP-GPUSWITCH: taken at the next load)
      viewGroups: () =>
        gpuViewGroups({
          active: { world: this.ctx.view?.gpu ?? null, stage: stageGpu() },
          mode: this.mode,
          reload: (mode) => globalThis.location?.assign?.(reloadUrl(globalThis.location.href, mode)),
        }),
    }));
    T.setUndo?.(this.undo.length > 0, this.redo.length > 0);
    const bar = (this.bar = T.el);
    // (the Patrols and Movie toggles go with the scene's tools: editor/patrolPanel.js, cinemaPanel.js)
    this.sceneTools = T.tools('scene');
    // (the climbers' planned routes in the view: render/climbRoute.js; the same toggle in the Rig's bar)
    this.sceneTools.append(routeToggleButton());
    // scene animation keys: the scene's lights and cameras as a timeline (editor/sceneAnimPanel.js)
    this.sceneAnim = new SceneAnimPanel(this);
    // the scene's game logic: its rules and scripts, and what they do while it plays (editor/logicPanel.js, FEAT-152)
    this.logicPanel = new LogicPanel(this);
    // the scene's routes, stations, lines and timetables; departures; live counts in Play (editor/routingPanel.js, FEAT-238 RT4)
    this.routingPanel = new RoutingPanel(this);
    this.sceneBtn = T.mods.scene.pick;
    this.rigKind = remembered(RIG_KEY, 'human', (k) => RIG_OBJECTS.some((o) => o.kind === k));
    this.storyId = remembered(STORY_KEY, null);
    // the Rig's agent (ai/agents.js: a foot soldier, a knight, a sniper...): the human the Rig makes
    this.rigAgent = loadRigAgent() ?? ensureLibrary().find((a) => a.kind === 'human')?.name ?? null;
    this.showRigSelection();
    // the Groups' group (ai/groups.js: the library seeded with the presets)
    this.groupId = loadGroupSel() ?? ensureGroups()[0]?.id ?? null;
    // (WP-GROUPFLOW2) a group's copy of a city graph set to drive the city's riots or dangers: the city runs it
    adoptCityFlows(ensureGroups());
    this.showGroupSelection();
    // the Objects' object (the model library's: objects/modelStore.js), kept for the next visit
    this.objectId = remembered(OBJECT_KEY, null, (v) => !!v);
    this.showObjectSelection();
    this.showVehicleSelection();
    T.setSelection('story', 'Open the Story');
    this.menu = el('div', { id: 'sceneMenu', hidden: true });
    document.body.append(bar, this.menu);
    // 🤖 Assistant (PLAN3 FM): a local model (Ollama) or an MCP client asked about what is
    // marked here, acting through the editor's commands (editor/assistantPane.js), beside ? Help
    const ai = el('button', { class: 'assistantBtn', title: 'The AI assistant: ask a local model (Ollama) or an MCP client (Claude Code…) about what is selected; its changes previewed, applied with undo', onclick: () => this.openAssistant() }, '🤖 Assistant');
    const cfg = el('button', { class: 'assistantBtn', title: 'Configuration: Ollama, the MCP bridge and the local helper servers (photo to 3D, floor plan, world map, lip sync)', onclick: () => this.openConfig() }, '⚙ Config');
    T.helpBtn?.before?.(cfg, ai);
    this.assistantBtn = ai;
    this.configBtn = cfg;
    // Esc closes the picker (before anything else takes the key)
    window.addEventListener?.('keydown', (e) => {
      if ((e.code === 'Escape' || e.key === 'Escape') && !this.menu.hidden) {
        e.stopPropagation();
        e.preventDefault?.();
        this.toggleMenu(false);
      }
    }, true);
    // a click elsewhere closes the picker
    document.addEventListener?.('pointerdown', (e) => {
      if (!this.menu.hidden && !this.menu.contains(e.target) && !bar.contains(e.target)) this.toggleMenu(false);
    });
    // edit mode: the outliner on the left, the properties on the right
    this.outliner = el('div', { id: 'outliner', hidden: true });
    this.props = el('div', { id: 'props', hidden: true });
    this.palette = el('div', { id: 'palette', hidden: true });
    this.stageRoot = el('div', { id: 'stageRoot', hidden: true });
    document.body.append(this.outliner, this.props, this.palette, this.stageRoot);
    // each folds to a tab at its edge (its ✕, the View menu, Tab: ui/panes.js); the palette beside the outliner follows it
    registerPane(this.outliner, { module: 'scene', id: 'outliner', label: 'Outliner', side: 'left', onChange: (h) => document.body.classList.toggle('outlinerOff', h) });
    registerPane(this.props, { module: 'scene', id: 'properties', label: 'Properties', side: 'right' });
    this.hint = el('div', { id: 'editHint', hidden: true });
    document.body.append(this.hint);
    // the scene's name in the bar (a scene is loaded from elsewhere too: a story's action, a place, the Play GUI)
    this.showScene();
    this.life.every(700, () => this.showScene());
  }

  /** The Assistant pane (editor/assistantPane.js), made the first time: shown, or hidden (show false). → the pane. */
  async openAssistant(show) {
    if (!this.assistant) {
      const { AssistantPane } = await import('./assistantPane.js');
      this.assistant ??= new AssistantPane(this);
    }
    this.assistant.toggle(show);
    this.assistantBtn?.classList.toggle('on', this.assistant.shown);
    return this.assistant;
  }

  /** The configuration page (editor/configPage.js), opened in the main editor area. */
  async openConfig() {
    if (!this.assistant) {
      const { AssistantPane } = await import('./assistantPane.js');
      this.assistant ??= new AssistantPane(this);
    }
    const { openConfigPage } = await import('./configPage.js');
    return openConfigPage({ ed: this, pane: this.assistant });
  }

  /** The editor gone (the page torn down, main.js): its timers and its panels' stopped. */
  dispose() {
    this.life.free();
  }

  /** The Scene module's selection: the scene's name. */
  showScene() {
    const n = (this.files?.mark() ?? '') + (this.ctx.scene?.name ?? 'Scene'); // (• unsaved changes: first, the name may be cut short)
    this.starts?.sync(); // (the fire at start's state, ▶ deploy: a scene opened from elsewhere too)
    if (n !== this.topBar.selection('scene')) this.topBar.setSelection('scene', n);
  }

  /** A module made active: the Scene in the mode it was last in, the Rig, the Story. */
  openModule(k) {
    this.toggleMenu(false);
    if (k === 'scene') return this.setMode(moduleOf(this.mode) === 'scene' ? this.mode : this.lastWorldMode ?? 'play');
    return this.setMode(k);
  }

  /** The Rig's selection in the bar: its agent's name (a human's stage), else the object's. */
  showRigSelection() {
    const human = this.rigKind === 'human' && this.rigAgent;
    this.topBar.setSelection('rig', human ? this.rigAgent : rigLabel(this.rigKind), human ? `${this.rigAgent} (an agent of the library)` : undefined);
    this.libActs('rig');
  }

  /**
   * The item shown's Duplicate, Rename…, Delete… at the head of its module's second row (the Rig's agent, the
   * group, the object: not in the ▾ picker, which has the File section).
   */
  libActs(key) {
    const row = this.topBar?.tools?.(key);
    if (!row?.prepend) return;
    let box = row.querySelector?.(':scope > .libActs');
    if (!box) {
      box = el('span', { class: 'libActs' });
      row.prepend(box);
    }
    const b = (label, fn, title, cls = '') => el('button', { type: 'button', class: `tool ${cls}`.trim(), title, onclick: fn }, label);
    const acts = (name, act) => [b(DUPLICATE_LABEL, () => act('duplicate'), `A copy of ${name}, whole, opened (${DUPLICATE_KEY}; Ctrl+Z right after takes it back)`), b('✎ Rename…', () => act('rename'), `Rename ${name}`), b('🗑 Delete…', () => act('delete'), `Delete ${name} from the library`, 'x')];
    if (key === 'rig') {
      const cur = this.rigKind === 'human' && this.rigAgent && ensureLibrary().some((a) => a.name === this.rigAgent) ? this.rigAgent : null;
      box.replaceChildren(...(cur ? acts(cur, (w) => this.agentAct(w, cur)) : []));
    } else if (key === 'groups') {
      const G = ensureGroups().find((g) => g.id === this.groupId) ?? null;
      box.replaceChildren(...(G ? acts(G.name, (w) => this.groupAct(w, G.id)) : []));
    } else if (key === 'objects') {
      const E = this.objectId ? getEntry(this.objectId) : null;
      box.replaceChildren(...(E ? acts(E.name, (w) => this.objectAct(w, E)) : []));
    }
  }

  /** The Rig's object (its selection, rig/objects.js RIG_OBJECTS): in the bar, kept for the next visit. */
  setRigKind(kind, fromStage = false) {
    if (!RIG_OBJECTS.some((o) => o.kind === kind)) return;
    this.rigKind = kind;
    this.showRigSelection();
    keep(RIG_KEY, kind);
    if (!fromStage && this.stages.rig && this.stages.rig.kind !== kind) this.stages.rig.select({ kind });
  }

  /** The Story's storyline (its selection): the one ▶ Run plays. */
  setStory(S, fromStage = false) {
    if (!S) return;
    this.storyId = S.id;
    this.topBar.setSelection('story', S.name);
    keep(STORY_KEY, S.id);
    if (!fromStage) this.stages.story?.select?.(S.id);
  }

  setHint(t) {
    this.hint.textContent = t ?? '';
    this.hint.hidden = !t || (this.mode !== 'edit' && this.mode !== 'rig');
  }

  /** Switch mode: 'play', 'edit', 'rig' (or 'camp': the drone camp's stage). */
  async setMode(m, what) {
    const C = this.ctx;
    if (m === this.mode && m !== 'rig') return;
    this.stopGait(false);
    // (a start armed in the sub navigation: dropped in Edit world or the Terrain mode only, FEAT-380)
    if (m !== 'edit' && m !== 'terrain') this.starts?.disarm();
    const prev = this.mode;
    if (STAGE_MODES.includes(prev)) this.stages[prev]?.hide();
    // (the Scene module comes back to the mode it was in: editor/topBar.js)
    if (prev === 'play' || prev === 'edit' || prev === 'terrain') this.lastWorldMode = prev;
    this.mode = m;
    this.toggleMenu(false);
    this.topBar.setMode(m);
    document.body.dataset.mode = m;
    const editing = m === 'edit';
    this.outliner.hidden = this.props.hidden = !editing;
    this.palette.hidden = true;
    this.gizmo.enabled = editing && this.sel >= 0;
    this.gizmoHelper.visible = this.gizmo.enabled;
    this.terrain.group.visible = editing || m === 'terrain';
    // the Terrain mode (editor/terrainMode.js): the ground from above, its areas and brushes
    if (prev === 'terrain') this.terrainMode.leave();
    // (the scene's animation pane: away outside Edit world and the Terrain mode)
    if (!editing && m !== 'terrain') this.sceneAnim?.hide?.();
    // (the game logic pane: in Edit world and in Play, where it shows the rules firing)
    if (!editing && m !== 'play') this.logicPanel?.hide?.();
    if (!editing && m !== 'play' && m !== 'terrain') this.routingPanel?.hide?.();
    this.patrol.setMode(m);
    this.cable.setMode(m);
    this.lightTool.setMode(m);
    this.cinema.setMode(m);
    this.lights.setMode(m);
    this.curves.setMode(m);
    this.box.visible = editing && this.sel >= 0;
    C.playGui.domElement.style.display = m === 'play' ? '' : 'none';
    if (editing) {
      if (C.walk.active) C.walk.exit();
      C.setTool('inspect');
      // the scene as it starts: what you edit
      if (prev === 'play') C.restart();
      C.state.running = false;
      // (the worker an edit's place is built again in made now, its modules loaded before a group is placed: ui/rebuildAhead.js)
      C.warmRebuild?.();
      this.refresh();
      this.setHint('Click an object to select it · drag the arrows to move, the ring to turn · Del removes · Ctrl+D duplicates · Ctrl+Z undo');
    } else if (m === 'rig') this.setHint('Click a figure to select it · drag to orbit, wheel to zoom · its parts and hit zones on the left, its properties on the right, its sections above · P plays, E edits the world');
    else this.setHint(null);
    if (m === 'terrain') {
      if (C.walk.active) C.walk.exit();
      C.setTool('inspect');
      if (prev === 'play') C.restart();
      C.state.running = false;
      this.terrainMode.enter();
    }
    if (m === 'play') {
      C.state.running = true;
      if (prev === 'edit' || prev === 'terrain') C.restart();
    }
    C.view.paused = STAGE_MODES.includes(m);
    this.stageRoot.hidden = !STAGE_MODES.includes(m);
    this.showStages();
    if (STAGE_MODES.includes(m)) {
      this.stageRoot.querySelectorAll(':scope > div').forEach((d) => (d.hidden = d.dataset.stage !== m));
      // (nothing to show: the rig keeps what it had; the first time, what the page's address asks for (?obj=helicopter,
      // ?dragon, ?phoenix: rig/stage.js opens it), else the Rig's selection kept in this browser)
      const asked = m === 'rig' && !this.rigShown && !what ? urlRigKind() : null;
      const target = m === 'rig' ? what ?? (asked ? null : this.rigTarget()) ?? (this.rigShown || asked ? null : { kind: this.rigKind }) : m === 'groups' || m === 'objects' ? what ?? null : null;
      if (m === 'rig') this.rigShown = true;
      // (the Groups' stage made for a link's group: that one built from the start, not the one kept first; WP-FIGHTYARD)
      if (m === 'groups' && typeof target === 'string' && !this.stages.groups) this.groupLink = target;
      const st = await this.stage(m);
      if (this.mode !== m) return;
      st.show();
      if (target) st.select?.(target);
    }
    const u = new URL(location.href);
    if (m === 'play') u.searchParams.delete('mode');
    else u.searchParams.set('mode', m);
    try {
      history.replaceState(null, '', u);
    } catch {
      /* (a page in a sandbox may not) */
    }
  }

  /** The rig or camp stage, built the first time it is needed. */
  async stage(m) {
    if (this.stages[m]) return this.stages[m];
    // (one mount however many ask while it loads: a mode switched to while a picker loaded its stage
    // mounted it twice, two panels one over the other, the old one's text showing through)
    this.stageLoads ??= {};
    return (this.stageLoads[m] ??= this.mountStage(m).finally(() => delete this.stageLoads[m]));
  }
  async mountStage(m) {
    const box = el('div', { 'data-stage': m, class: 'stage' });
    this.stageRoot.append(box);
    box.append(el('div', { class: 'loading' }, m === 'rig' ? 'Loading the rig…' : m === 'story' ? 'Loading the story…' : m === 'groups' ? 'Loading the groups…' : m === 'objects' ? 'Loading the objects…' : 'Loading the camp…'));
    const back = () => this.setMode(this.lastWorldMode ?? 'play');
    const params = new URLSearchParams(location.search);
    const st =
      m === 'objects'
        ? (await import('../objects/stage.js')).mountObjects(box, this.objectsOpts())
        : m === 'vehicles'
        ? (await import('../editor/vehiclePage.js')).mountVehicles(box, this.vehiclesOpts())
        : m === 'groups'
        ? (await import('./groups/stage.js')).mountGroups(box, this.groupsOpts())
        : m === 'story'
        ? (async () => {
            const { mountStory } = await import('../story/storyPage.js');
            // (the scenes of their own in the examples' index: public/examples/scenes/, PLAN3 HE)
            const own = await pageScenes().scenes();
            const ed = this;
            return mountStory(box, {
              // its tools in the bar's second row; the storyline picked in the bar (editor/topBar.js)
              toolbar: this.topBar.tools('story'),
              storyId: this.storyId,
              files: this.libraryFiles,
              onStory: (S) => this.setStory(S, true),
              // (the open project's own scenes first, `@<id>`, as they are when the field is drawn: editor/fileMenu.js sceneChoices, FEAT-9)
              get scenes() {
                const list = own.filter((e) => !e.page).map((e) => [e.id, e.title]);
                return ed.files ? ed.files.sceneChoices(list) : list;
              },
              // ▶ Run: the storyline from its start, in Play (main.js runs it: story/runner.js)
              play: async (S, at = null) => {
                const R = this.ctx.story;
                R?.start(S);
                // (from a node of the board: story/storyPage.js's ▶ Play from here)
                if (R && at) {
                  const { newRun } = await import('../story/story.js');
                  R.run = newRun(S, at);
                  R.mark?.();
                  R.frame?.(0);
                }
                this.setMode('play');
              },
              run: () => this.ctx.story?.run ?? null,
            });
          })()
        : m === 'rig'
        ? (await import('../rig/stage.js')).mountRig(box, {
            params,
            placeSquad: (node) => this.placeSquad(node),
            // (the squad designer's place now: the 👥 Groups module)
            openGroups: (A) => this.groupWith(A),
            openObject: (id) => this.selectObject(id),
            // laid out as Edit world: its list left, its properties right, its sections in the bar's second row
            layout: 'editor',
            toolbar: this.topBar.tools('rig'),
            onKind: (k) => this.setRigKind(k, true),
            onAgent: (A) => this.onRigAgent(A),
          })
        : (await import('./camp/stage.js')).mountCamp(box, { onExit: back, params });
    this.stages[m] = await st;
    // (its second row filled by the stage: the item's actions put back at its head)
    this.libActs(m);
    box.querySelector(':scope > .loading')?.remove();
    // (built for a picker, behind another mode: only the active module's stage on the screen)
    this.showStages();
    return this.stages[m];
  }

  /**
   * The modules' stages (the Rig, the Story, the camp): the one of the mode shown, every other
   * hidden (src/style.css: a hidden stage is never drawn, whatever display its own styles give it).
   * A stage loaded for a picker (the Story's list of storylines, from the Rig) stays behind.
   */
  showStages() {
    for (const box of this.stageRoot.children) if (box.dataset?.stage) box.hidden = box.dataset.stage !== this.mode;
    this.stageRoot.hidden = !STAGE_MODES.includes(this.mode);
  }

  /** A squad designed in the Rig (rig/agentPanel.js): into the scene where the view looks, selected in Edit world. */
  async placeSquad(node) {
    const C = this.ctx;
    const t = C.view.controls?.target;
    const q = t ? C.view.root.worldToLocal(t.clone()) : null;
    const [sx, , sz] = C.scene.world?.size ?? [40, 0, 40];
    node.x = +(q?.x ?? sx / 2).toFixed(1);
    node.z = +(q?.z ?? sz / 2).toFixed(1);
    this.snapshot();
    C.scene.objects.push(node);
    await this.setMode('edit');
    this.selectNode(node);
    this.rebuild();
    this.setHint(`Placed: the squad ${node.params?.name ?? ''} (${node.params?.men?.length ?? 0} men${node.children?.length ? `, ${node.children.length} more` : ''}).`);
  }

  /** What the rig should show: the character or vehicle selected in the world, if one is (rig/objects.js). */
  rigTarget() {
    return rigTargetFor(this.node());
  }

  /*
   * Objects in objects (models/composite.js): the selection (sel) is an object's number in the
   * world as the voxelizer numbers them, depth first (a parent, then what is in it); the same as
   * its voxels' owner and its world.origins entry. A child's x, z, y, turn and tilts are in its
   * parent's frame; the gizmo shows and moves it in the world (world.objectTree: its record there
   * and its parent's pose).
   */
  /** The current world's objects, numbered. */
  entries() {
    return flattenObjects(this.ctx.scene.objects);
  }
  /** The selected object's entry ({ node, parent, list, at, end, depth }), or null. */
  cur() {
    return this.sel >= 0 ? this.entries()[this.sel] ?? null : null;
  }
  node() {
    return this.cur()?.node ?? null;
  }
  /** The pose (in the world, as built) of the object an entry is in; null at the top. */
  parentPose(e = this.cur()) {
    return e && e.parent >= 0 ? this.ctx.sim.world.objectTree?.[e.parent]?.pose ?? null : null;
  }
  /** Select an object by itself (its number changes when objects go in or out of others). */
  selectNode(n) {
    this.sel = this.entries().findIndex((e) => e.node === n);
    return this.sel;
  }

  /**
   * A module's picker (the top bar's ▾: editor/topBar.js), under its button: the Scene's (open,
   * save, new, import, export), the Rig's objects, the Story's storylines.
   */
  toggleMenu(show = this.menu.hidden, key = this.menuFor ?? 'scene', anchor = null) {
    this.menu.hidden = !show;
    for (const M of Object.values(this.topBar?.mods ?? {})) M.pick.classList.toggle('open', show && M.box.dataset.module === key);
    if (!show) return;
    this.menuFor = key;
    const r = (anchor ?? this.topBar.mods[key]?.pick)?.getBoundingClientRect?.();
    if (r) {
      this.menu.style.left = `${Math.max(8, Math.min(r.left, innerWidth - 352))}px`;
      this.menu.style.right = 'auto';
    }
    const m = this.menu;
    m.replaceChildren();
    m.dataset.module = key;
    // (its headings fold, as they were: ui/tree.js; once it is built)
    setTimeout(() => !m.hidden && m.dataset.module === key && foldHeadings(m, `menu:${key}`), 0);
    const item = (label, fn, cls, title) => el('button', { class: cls, title, onclick: () => (this.toggleMenu(false), fn()) }, label);
    if (key === 'rig') return this.rigMenu(m, item);
    if (key === 'vehicles') return this.vehiclesMenu(m, item);
    if (key === 'story') return void this.storyMenu(m, item);
    if (key === 'groups') return this.groupsMenu(m, item);
    if (key === 'objects') return void this.objectsMenu(m, item);
    const C = this.ctx;
    // File: new, open (a project: an example or one's own), save, save as, bake, how it starts (editor/fileMenu.js)
    this.files.menu(m, item);
    m.append(el('h4', {}, 'In this browser'));
    m.append(
      item('Save in this browser…', () => this.save()),
      item('🕘 Version history…', () => this.showVersions()),
    );
    const mine = store.all();
    if (Object.keys(mine).length) {
      m.append(el('h4', {}, 'Saved in this browser'));
      for (const name of Object.keys(mine).sort())
        m.append(
          el(
            'div',
            { class: 'row' },
            item(name, async () => (await this.files.confirmLeave()) && (this.open(cloneScene(mine[name])), this.files.opened({ name }))),
            el('button', { class: 'x', title: 'Delete', onclick: async (e) => (e.stopPropagation(), (await askConfirm(`Delete "${name}"?`, { ok: 'Delete', danger: true })) && (store.drop(name), this.toggleMenu(true))) }, '✕'),
          ),
        );
    }
    // (the built-in scenes are example projects, public/examples/scenes/: File › Open…, not listed here)
  }

  /**
   * The Rig's picker: the agents of the library by kind (humans: a foot soldier, a knight, a sniper...;
   * dogs; animals; vehicles: ai/agents.js), + New agent…, Duplicate, Rename, Delete; then the other
   * objects it rigs (rig/objects.js: a squad, the dragon, a jet, a boat...). An agent picked is loaded
   * onto the Rig's figure whole (its tree, gear, looks, body: rig/agentPanel.js select).
   */
  rigMenu(m, item) {
    const lib = ensureLibrary();
    // (its file actions; the agents, creatures and rig objects: File › Open…; the agent shown's Duplicate, Rename, Delete: the second row, libActs)
    this.libraryFiles.menu('agent', m, item);
    void lib;
    // (FEAT-381: the rig file of what is on the stage is the second row's 📁 Import/Export, as the other editors' files: rig/rigWorkbenchPanel.js)
    const t = RIG_PLACE[this.rigKind];
    if (t && MODELS[t]) {
      m.append(el('h4', {}, 'Into the scene'));
      m.append(item(`+ Place: ${MODELS[t].label.replace(/ \(.*\)$/, '')}`, () => this.placeFromLibrary(t), '', 'In Edit world: click where it should go'));
    }
  }

  /** An agent of the library picked: the Rig on it (its whole definition on the figure), kept for the next visit. */
  selectAgent(name) {
    this.rigAgent = name;
    saveRigAgent(name);
    this.setRigKind('human', true);
    this.showRigSelection();
    return this.setMode('rig', { kind: 'human', agent: name });
  }

  /**
   * The look bench's Rig close-up (ui/lookBench.js, AAA A0): an example agent (a { figure }: its id in
   * public/examples/agents/) on the Rig's stage, framed as the assistant's showAgent frames it ({ view, shot, turn,
   * distance }). The agent is its file's, with the shot's own kit and looks over it (render/lookBench.js benchAgent),
   * put in the library as "<title> (look bench)" (written again each time: a user's own agent of the title untouched).
   *
   * The Rig's agent panel keeps its own copy of the library, read when it was mounted: it is read again before the
   * agent is picked, else its select finds no such agent and the figure keeps the agent it had, his kit and looks
   * (the close-ups of Lena and Ines shot as the first preset, a soldier in his helmet, sunglasses and headset). Picked
   * always (a page of the same run opens on the last shot's agent of that name: his old kit on the figure).
   */
  async benchFigure(a) {
    const { AGENT_EXAMPLE_FILES, normalizeAgent, putAgent } = await import('../ai/agents.js');
    const { benchAgent } = await import('../render/lookBench.js');
    const E = AGENT_EXAMPLE_FILES.find((e) => e.id === a.figure || e.title === a.figure);
    if (!E) throw new Error(`no example agent "${a.figure}"`);
    const A0 = (E.file?.agents ?? []).find((q) => q?.name === E.title);
    if (!A0) throw new Error(`the agent file of "${a.figure}" has no ${E.title}`);
    const A = normalizeAgent(benchAgent(A0, { kit: a.kit, looks: a.looks, name: `${E.title} (look bench)` }));
    // (put in once the Rig is up, its agent panel read again at once: its autosave of the agent shown at the page's start,
    // a moment later, wrote its old copy of the library over the bench's agent, rig-hands' "No agent")
    const st = await this.stage('rig');
    await st.ready;
    const put = () => {
      const lib = ensureLibrary();
      putAgent(lib, A);
      if (!saveLibrary(lib)) throw new Error(`the agent library could not be saved (the browser's storage full or off): ${A.name}`);
      st.agents?.reload?.();
    };
    put();
    await this.selectAgent(A.name);
    // (still there? else put again and picked again: the figure shown and the library's one the same agent)
    if (!ensureLibrary().some((q) => q.name === A.name)) {
      put();
      await this.selectAgent(A.name);
    }
    const { AssistantApi } = await import('./assistantApi.js');
    this.assistantApi ??= new AssistantApi(this);
    const r = await this.assistantApi.showAgent({ name: A.name, view: a.view, detail: a.detail ?? 'high', shot: a.shot, turn: a.turn, ...(a.distance ? { distance: a.distance } : {}) });
    // (a wrong figure is no picture: the bench says so rather than shooting another agent)
    const on = this.stages.rig?.selected?.name;
    if (on !== A.name) throw new Error(`the Rig shows ${on ?? 'nobody'}, not ${A.name}`);
    return r;
  }

  /** The agent the Rig is on now (its definition from the library), or null. */
  rigAgentDef() {
    return this.rigKind === 'human' && this.rigAgent ? ensureLibrary().find((a) => a.name === this.rigAgent) ?? null : null;
  }

  /** + New agent… (rig/agentPanel.js openNewAgent): then picked. */
  async newAgent(lib) {
    const { openNewAgent } = await import('../rig/agentPanel.js');
    openNewAgent(lib, { onCreate: (a) => (this.stages.rig?.agents?.reload(), this.selectAgent(a.name)) });
  }

  /** Duplicate, rename or delete an agent of the library (the stage's own copy read again). */
  async agentAct(what, name) {
    const lib = ensureLibrary();
    // (⧉ Duplicate: the one shared way, editor/libraryFileMenu.js duplicate, WP-DUPLICATE)
    if (what === 'duplicate') return this.libraryFiles.duplicate('agent', name);
    if (what === 'rename') {
      const to = await askText(`Rename the agent "${name}" to:`, name);
      if (!to || to.trim() === name) return;
      if (!renameAgent(lib, name, to)) return notify(`"${to.trim()}": that name is taken (or empty).`, { error: true });
      saveLibrary(lib);
      this.stages.rig?.agents?.reload();
      return this.selectAgent(to.trim());
    }
    if (what === 'delete') {
      if (!(await askConfirm(`Delete the agent "${name}" from the library?`, { ok: 'Delete', danger: true }))) return;
      deleteAgent(lib, name);
      saveLibrary(lib);
      this.rigAgent = lib.find((a) => a.kind === 'human')?.name ?? null;
      saveRigAgent(this.rigAgent);
      this.stages.rig?.agents?.reload();
      if (this.rigAgent && this.mode === 'rig' && this.rigKind === 'human') return this.selectAgent(this.rigAgent);
      this.showRigSelection();
    }
  }

  /** The Rig's agent changed on its stage (picked, renamed there): the bar says so. */
  onRigAgent(A) {
    if (!A) return;
    this.rigAgent = A.name;
    saveRigAgent(A.name);
    this.showRigSelection();
  }

  /** The Story's picker: the storylines kept in this browser; the one picked is the one ▶ Run plays. */
  async storyMenu(m, item) {
    m.append(el('h4', {}, 'Loading the storylines…'));
    const st = await this.stage('story');
    if (this.menu.hidden || this.menuFor !== 'story') return;
    m.replaceChildren();
    // (its file actions; the storylines themselves: File › Open…)
    this.libraryFiles.menu('story', m, item);
    void st;
  }

  /* ---------------- the 👥 Groups module (ai/groups.js, src/editor/groups/) ---------------- */

  /** The Groups' selection in the bar: the group's name. */
  showGroupSelection() {
    const G = ensureGroups().find((g) => g.id === this.groupId) ?? null;
    this.topBar.setSelection('groups', G ? G.name : 'New group', G ? `${G.name} (${describeGroup(G, ensureLibrary())})` : undefined);
    this.libActs('groups');
  }

  /** The Groups stage's options (src/editor/groups/stage.js): the libraries, the group shown, placing, files. */
  groupsOpts() {
    // (a link's group, ?mode=groups&group=…: shown from the start; one not in the library: none, said; WP-FIGHTYARD)
    const link = this.groupLink ?? null;
    this.groupLink = null;
    return {
      link,
      toolbar: this.topBar.tools('groups'),
      groups: () => ensureGroups(),
      agents: () => ensureLibrary(),
      save: (lib) => saveGroups(lib),
      groupId: this.groupId,
      onGroup: (G) => {
        this.groupId = G.id;
        saveGroupSel(G.id);
        this.showGroupSelection();
      },
      place: (G) => this.placeGroup(G),
      files: this.libraryFiles,
      // (WP-GROUPFLOW2) the running world: the behaviour graph's 👁 Watch reads the city's and the animals' machines in it
      world: () => this.ctx.sim?.world ?? null,
      // (the scene's terrain areas: a group's home as a place in the world, ai/placeAreas.js, FEAT-232)
      sceneAreas: () => sceneAreaList(this.ctx.scene?.objects ?? []),
      drawPlace: async () => {
        await this.setMode('terrain');
        this.terrainMode.setTool?.('areas');
      },
    };
  }

  /** The Vehicles stage's options (src/editor/vehiclePage.js): the vehicle shown, the toolbar. */
  vehiclesOpts() {
    return { toolbar: this.topBar.tools('vehicles') };
  }

  /** The Vehicles' selection in the bar. */
  showVehicleSelection() {
    this.topBar.setSelection('vehicles', 'Vehicles');
  }

  /**
   * The Groups' picker: the library's groups by heading (squads, patrols and crews; flocks, herds and
   * packs; schools and troops), + New group…, Duplicate, Rename, Delete; + Place it in the scene.
   */
  vehiclesMenu(m, item) {
    m.append(document.createElement('div'));
    // (the vehicles are listed and edited on the stage; opening the module takes you there)
    const go = () => this.setMode('vehicles');
    m.append(item('Open the Vehicles editor', go, '', 'HUD layout and button mappings for every vehicle'));
  }

  groupsMenu(m, item) {
    const lib = ensureGroups();
    const A = ensureLibrary();
    // (its file actions; the groups: File › Open…; the group shown's Duplicate, Rename, Delete: the second row, libActs)
    this.libraryFiles.menu('group', m, item);
    void A;
    const cur = lib.find((g) => g.id === this.groupId) ?? null;
    if (cur) m.append(el('h4', {}, 'Into the scene'), item(`+ Place: ${cur.name}`, () => this.placeGroup(cur), '', 'In Edit world, where the view looks, as one object'));
  }

  /** A group of the library picked: the Groups module on it, kept for the next visit. */
  async selectGroup(id) {
    this.groupId = id;
    saveGroupSel(id);
    this.showGroupSelection();
    if (this.mode !== 'groups') await this.setMode('groups', id);
    else this.stages.groups?.select(id);
  }

  /**
   * The Rig's 👥 New group with it: a new squad of the library with this agent its first member, opened in 👥 Groups
   * (an agent not in the library yet: Groups as it was).
   */
  groupWith(A) {
    if (!A?.name || !ensureLibrary().some((a) => a.name === A.name)) return this.openModule('groups');
    const lib = ensureGroups();
    const g = createGroup(lib, { kind: 'squad', name: `${A.name}’s squad` });
    const n = putGroup(lib, { ...g, members: [{ agent: A.name, count: 1 }] });
    saveGroups(lib);
    return this.selectGroup(n.id);
  }

  /** + New group… (src/editor/groups/panel.js openNewGroup): then picked. */
  async newGroup(lib) {
    const { openNewGroup } = await import('./groups/panel.js');
    openNewGroup(lib, { save: (L) => saveGroups(L), onCreate: (G) => this.selectGroup(G.id) });
  }

  /** Duplicate, rename or delete a group of the library. */
  async groupAct(what, id) {
    const lib = ensureGroups();
    const G = lib.find((g) => g.id === id);
    if (!G) return;
    if (what === 'duplicate') return this.libraryFiles.duplicate('group', id);
    if (what === 'rename') {
      const to = await askText(`Rename the group "${G.name}" to:`, G.name);
      if (!to || to.trim() === G.name) return;
      if (!renameGroup(lib, id, to)) return notify(`"${to.trim()}": that name is taken (or empty).`, { error: true });
      saveGroups(lib);
      return this.selectGroup(id);
    }
    if (what === 'delete') {
      if (!(await askConfirm(`Delete the group "${G.name}" from the library? (Scenes that hold it keep their copy.)`, { ok: 'Delete', danger: true }))) return;
      deleteGroup(lib, id);
      saveGroups(lib);
      this.groupId = lib[0]?.id ?? null;
      saveGroupSel(this.groupId);
      this.showGroupSelection();
      if (this.mode === 'groups') this.stages.groups?.panel.reload();
    }
  }

  /** A group into the scene where the view looks, as one object (library/models/agentGroup.json), selected in Edit world. */
  async placeGroup(G) {
    const C = this.ctx;
    const node = groupObject(G, ensureLibrary(), { animSets: loadAnimSets() });
    const t = C.view.controls?.target;
    const q = t ? C.view.root.worldToLocal(t.clone()) : null;
    const [sx, , sz] = C.scene.world?.size ?? [40, 0, 40];
    node.x = +(q?.x ?? sx / 2).toFixed(1);
    node.z = +(q?.z ?? sz / 2).toFixed(1);
    this.snapshot();
    // (into Edit world first: from Play its place is started again there, without the group; then it is added)
    await this.setMode('edit');
    C.scene.objects.push(node);
    // (selected before the rebuild, which shows it: the group's properties, not the world's)
    this.selectNode(node);
    // (its place built again in a worker, the world as it was drawn till it is in: no frame of the page's thread
    // spent on voxels the group does not add; WP-PLACEFAST, ui/rebuildAhead.js. No worker: at once, as before)
    this.rebuild({ later: true });
    this.setHint(`Placed: the group ${G.name} (${describeGroup(G, ensureLibrary())}).${G.behaviour.mode === 'patrol' ? ' Its route: ◇ Patrols.' : ''}`);
  }

  /* ---------------- the 📦 Objects module (src/objects/) ---------------- */

  /** The Objects' selection in the bar: the object's name. */
  showObjectSelection(E = null) {
    const e = E ?? (this.objectId ? getEntry(this.objectId) : null);
    this.topBar.setSelection('objects', e ? e.name : this.objectId ? 'Object' : 'New object', e ? `${e.name} (${e.source})` : undefined);
    this.libActs('objects');
  }
  /** The Objects stage's options (src/objects/stage.js): the store, the object shown, placing. */
  objectsOpts() {
    return {
      toolbar: this.topBar.tools('objects'),
      store: modelStore(),
      objectId: this.objectId,
      onObject: (E) => {
        if (!E) return;
        this.objectId = E.id;
        keep(OBJECT_KEY, E.id);
        this.showObjectSelection(E);
      },
      onSaved: (E) => E.id === this.objectId && this.showObjectSelection(E),
      place: (E, look, coat, tack) => this.placeObject(E, look, coat, tack),
      openRig: async (motion) => {
        if (!motion?.entry) return;
        if (motion.kind === 'human') await this.setMode('rig', { kind: 'human' });
        else {
          const S = modelStore();
          const E = await S.get(motion.entry);
          const T = E ? (await import('../rig/objects.js')).rigTargetForEntry(E) : null;
          await this.setMode('rig', T ?? { kind: 'human', standIn: { kind: 'rigged', name: E?.name, entry: E?.id } });
        }
      },
      files: this.libraryFiles,
      // (its pictures: the model library's, editor/modelLibraryUi.js; objects/stage.js imports nothing from editor/)
      renderThumb: async (o) => (await import('./modelLibraryUi.js')).renderThumb(o),
    };
  }
  /**
   * The Objects' picker: the library's objects by heading (designed, scans, from photos, imported, or
   * their own), a search, + New object…, Duplicate, Rename, Delete; + Place it in the scene.
   */
  async objectsMenu(m, item) {
    const S = modelStore();
    const all = await S.list().catch(() => []);
    // (its file actions; the objects, searched: File › Open…; the object shown's Duplicate, Rename, Delete: the second row, libActs)
    this.libraryFiles.menu('object', m, item, all.find((e) => e.id === this.objectId)?.name ?? null);
    // (the creatures, read-only: a dog, an animal made an object on Open; a human on the Rig: objects/creatures.js)
    m.append(item('🐾 Creatures: dogs, animals, a human…', () => this.libraryFiles.openDialog('object', { tab: 'yours' }), '', 'Every dog breed, animal species and a human: open one as an object of yours (its figure, rigged), or on the 🦴 Rig'));
    const cur = all.find((e) => e.id === this.objectId) ?? null;
    if (cur) m.append(el('h4', {}, 'Into the scene'), item(`+ Place: ${cur.name}`, () => this.placeObject(cur), '', 'In Edit world, where the view looks'));
  }
  /** An object of the library picked: the Objects module on it. */
  async selectObject(id) {
    this.objectId = id;
    keep(OBJECT_KEY, id);
    this.showObjectSelection(getEntry(id));
    if (this.mode !== 'objects') await this.setMode('objects', id);
    else await this.stages.objects?.select(id);
  }
  /** + New object… (src/objects/panel.js openNewObject): made and opened (a file, a scan, a photo: its Import). */
  async newObject() {
    const { openNewObject } = await import('../objects/panel.js');
    openNewObject({
      onCreate: async ({ name, from }) => {
        if (this.mode !== 'objects') await this.setMode('objects');
        const st = await this.stage('objects');
        if (['import', 'cloud', 'photo'].includes(from)) {
          // (Import is a dialog of its own, FEAT-256)
          if (st.panel.openImport) st.panel.openImport();
          else st.section('io');
          st.panel.say(from === 'photo' ? 'Pick a photo (⤒ Photo…), then what to make of it.' : from === 'cloud' ? 'Pick the point cloud (⤒ Point cloud…).' : 'Pick its files (⤒ 3D files…).');
          return;
        }
        const E = await st.panel.create({ name, from });
        this.selectObject(E.id);
      },
    });
  }
  /** Duplicate, rename or delete an object of the library. */
  async objectAct(what, E) {
    const S = modelStore();
    const L = await import('../objects/library.js');
    if (what === 'duplicate') return this.libraryFiles.duplicate('object', E.id);
    if (what === 'rename') {
      const to = await askText(`Rename the object "${E.name}" to:`, E.name);
      if (to == null) return;
      if (!(await L.renameObject(S, E.id, to))) return notify(`"${to.trim()}": that name is taken (or empty).`, { error: true });
      if (this.mode === 'objects') await this.stages.objects?.select(E.id);
      return this.showObjectSelection(getEntry(E.id));
    }
    if (what === 'delete') {
      if (!(await askConfirm(`Delete the object "${E.name}" from the library? (Scenes keep its copy when it was small; else a missing-object sign named after it stands there.)`, { ok: 'Delete', danger: true }))) return;
      await L.deleteObject(S, E.id);
      const rest = await S.list();
      this.objectId = rest[0]?.id ?? null;
      keep(OBJECT_KEY, this.objectId ?? '');
      this.showObjectSelection();
      if (this.mode === 'objects') this.stages.objects?.select(this.objectId);
    }
  }
  /** An object into the scene where the view looks (an imported object of its library id), selected in Edit world. */
  /** An object of the library placed where the view looks; look: one of its looks (objects/objectLooks.js: its id '<id>#<look>', PLAN3 HL). */
  async placeObject(E, look = null, coat = null, tack = null) {
    const C = this.ctx;
    const t = C.view.controls?.target;
    const q = t ? C.view.root.worldToLocal(t.clone()) : null;
    const [sx, , sz] = C.scene.world?.size ?? [40, 0, 40];
    const L = getEntry(E.id) ?? E;
    // (rigged: an animal with it as its body, objects/rigFit.js; else, or in another look, an imported object: its id '<id>#<look>')
    const rig = lookedId(L, look) === L.id ? rigAnimalParams(L) : null;
    // (a creature in one of its coats: the animal of its species in it, FEAT-275; its body this object when rigged)
    const inCoat = coat ? coatPlacement(L, coat) : null;
    const node = inCoat ? { type: 'animal', params: { ...defaultParams('animal'), ...(rig ?? {}), ...inCoat }, x: +(q?.x ?? sx / 2).toFixed(1), z: +(q?.z ?? sz / 2).toFixed(1), rotation: 0 } : rig ? { type: 'animal', params: { ...defaultParams('animal'), ...rig }, x: +(q?.x ?? sx / 2).toFixed(1), z: +(q?.z ?? sz / 2).toFixed(1), rotation: 0 } : { type: 'imported', params: { ...defaultParams('imported'), ...importedParams(L), id: lookedId(L, look) }, x: +(q?.x ?? sx / 2).toFixed(1), z: +(q?.z ?? sz / 2).toFixed(1), rotation: 0, ignite: false };
    // (wearing its tack, FEAT-461: a horse as the animal, a dog as a dog of its breed, its kit's words: sim/animalTack.js tackParam)
    const TK = tack?.length ? objectTack(L) : null;
    if (TK) {
      const kit = tack.filter((k) => TK.list.some((t) => t.key === k)).join(', ');
      if (TK.kind === 'dog') Object.assign(node, { type: 'dog', params: { ...defaultParams('dog'), breed: TK.breed, kit } }), delete node.ignite;
      else if (node.type === 'animal') node.params.kit = kit;
      else Object.assign(node, { type: 'animal', params: { ...defaultParams('animal'), species: L.species, count: 1, kit } }), delete node.ignite;
    }
    // (a 📦 airport: its station's id unique in the scene, for flights to name: world/transport/routes/transitRoutes.js)
    stampAirportStation(node, C.scene.objects);
    this.snapshot();
    C.scene.objects.push(node);
    await this.setMode('edit');
    this.selectNode(node);
    this.rebuild();
    this.setHint(`Placed: ${E.name}${look || coat ? ` (${look ?? coat})` : ''}${TK ? ` wearing ${node.params.kit}` : ''} (📦 Objects).`);
  }

  worldMode() {
    return this.mode === 'edit' || this.mode === 'terrain' ? this.mode : 'play';
  }

  open(desc, key) {
    const C = this.ctx;
    if (STAGE_MODES.includes(this.mode)) this.setMode(this.lastWorldMode ?? 'play');
    if (key) C.state.scenario = key;
    this.select(-1);
    this.undo.length = this.redo.length = 0;
    this.syncUndo?.();
    // (an old scene's in-frame homes and patrol areas: places in the world from the start, FEAT-232)
    if (desc?.objects) toWorldAreas(desc);
    C.load(desc);
    if (this.mode === 'edit' || this.mode === 'terrain') C.state.running = false;
    // (opened from the code, this browser's store, a story's next scene: no file of its own; File › Open sets its own)
    if (!this.files?.opening) this.files?.opened({ id: key ?? null, example: !!key, name: key ? `${key}.scene.json` : null });
    this.refresh();
    if (this.mode === 'terrain') this.terrainMode.refresh(), this.terrainMode.fit();
  }

  newScene() {
    this.open({
      name: 'New scene',
      description: 'An empty piece of ground: add objects from Edit world › + Add.',
      world: { size: [30, 6, 30], h: 0.2, ground: 'soil' },
      timeScale: 1,
      view: { camera: [12, 14, 22] },
      objects: [],
    });
    this.setMode('edit');
  }

  async save() {
    const C = this.ctx;
    const name = await askText('Save this scene in this browser as:', C.scene.name ?? 'My scene');
    if (!name) return;
    const desc = sceneJson(C.scene, C.weather());
    desc.name = name;
    C.scene.name = name;
    if (!store.put(name, desc)) notify('This browser would not keep it (storage off or full): use Export JSON.', { error: true });
    // (a version in its history too: editor/versions.js)
    this.versions.keep(name, JSON.stringify(desc), { note: 'saved in this browser' }).catch(() => {});
  }

  /** The scene's name for its version history. */
  versionKey() {
    return this.ctx.scene?.name ?? this.ctx.state?.scenario ?? 'scene';
  }

  /**
   * Version history (editor/versions.js): the scene's versions, newest first, kept by hand or by
   * themselves (on save; every few minutes of editing); keep one now with a note, open one (undo
   * goes back to before), delete one.
   */
  showVersions() {
    const key = this.versionKey();
    const ov = openOverlay({ title: 'Version history', subtitle: key });
    const draw = async () => {
      const body = ov.body;
      body.replaceChildren();
      body.append(
        el('button', {
          class: 'ov-btn main',
          onclick: async () => {
            const note = await askText('A note for this version:', '');
            if (note === null) return;
            await this.versions.keep(key, this.state(), { note });
            draw();
          },
        }, 'Keep this version'),
      );
      const list = await this.versions.list(key).catch(() => []);
      if (!list.length) body.append(el('p', {}, 'No versions of this scene yet: keep one, save the scene, or edit for a few minutes.'));
      for (const v of list) {
        const row = el('div', { class: 'ov-field' });
        row.append(
          el('span', {}, `${new Date(v.savedAt).toLocaleString()} · ${v.note || (v.auto ? 'while editing' : 'kept')} · ${Math.max(1, Math.round(v.size / 1024))} kB`),
          el('span', {},
            el('button', {
              class: 'ov-btn',
              onclick: async () => {
                const json = await this.versions.get(v.id);
                if (!json) return;
                this.snapshot(); // (undo: back to the scene as it was before)
                this.restore(json);
                this.refresh();
                ov.close();
              },
            }, 'Open'),
            el('button', {
              class: 'ov-btn',
              onclick: async () => {
                await this.versions.remove(v.id);
                draw();
              },
            }, 'Delete'),
          ),
        );
        body.append(row);
      }
    };
    draw();
  }

  /* ---------------- the outliner and the properties ---------------- */
  refresh() {
    if (this.mode !== 'edit') return;
    const C = this.ctx, S = C.scene;
    this.cinema.ensureNames();
    const entries = this.entries();
    if (this.sel >= entries.length) this.sel = -1;
    const o = this.outliner;
    o.replaceChildren();
    o.append(el('h3', {}, S.name ?? 'Scene'));
    if (S.zones) {
      // the places (zones) of the world: the one you edit is lit; a click goes there (its
      // objects below, the camera on it). Each says where it is (outdoors, indoors, underground,
      // sealed), its size and its voxels (placeFacts).
      o.append(el('h4', { class: 'muted' }, 'Places'));
      const places = el('div', { class: 'list places' });
      for (const [k, z] of Object.entries(S.zones)) {
        // (a building's inside is no place of the list: only the one you are in)
        if (z.interior && k !== S.zone) continue;
        const f = placeFacts(z);
        places.append(
          el(
            'button',
            { class: k === S.zone ? 'on' : '', title: f.title, onclick: () => (C.goToPlace ? C.goToPlace(k) : (this.select(-1), C.activateZone(k), this.refresh())) },
            el('span', { class: 'pname' }, z.label ?? z.name),
            el('span', { class: 'facts' }, el('span', { class: 'tag' }, f.where), el('span', { class: 'tag' }, f.size), el('span', { class: 'tag' }, f.voxels)),
          ),
        );
        // (a place you can be put down in, the camp island's landing ground: the sub navigation's 🪂 Deploy here sets
        // where, its ▶ deploys: editor/sceneStartsBar.js, FEAT-380)
      }
      o.append(places);
      o.append(el('h4', { class: 'muted' }, 'Objects here'));
    }
    // the objects as a tree (ui/tree.js), grouped: the world and its ground, the people, the groups,
    // the lights, the cameras, the places and rooms, then the objects by kind (the palette's
    // headings); what is in an object under it; a place in an object (below deck in the carrier) is
    // a world of its own: a click goes there, to its objects. Each branch folds (Alt: all under it).
    const list = el('div', { class: 'list tree' });
    const index = new Map(entries.map((e, i) => [e.node, i]));
    // (an animal, a dog, a person by its species and its own name, its icon: "🐎 Horse 2", not "Animal"; FEAT-294)
    const names = (this.objectNamesNow = objectNames(entries.map((e) => e.node)));
    const nodeOf = (ob) => {
      if (isPlace(ob)) {
        const n = ob.objects?.length ?? 0;
        const go = () => (C.goToPlace ? C.goToPlace(ob.key) : (this.select(-1), C.activateZone(ob.key), this.refresh()));
        return {
          id: `place:${ob.key}`,
          icon: '⌂',
          label: ob.label ?? ob.name ?? ob.key,
          tag: 'place',
          cls: 'place',
          title: `${ob.name ?? ob.key}: a place of its own, ${n} object${n === 1 ? '' : 's'} in it. Click: go there`,
          onClick: go,
          extra: [el('button', { class: 'x', title: 'Delete this place and everything in it', onclick: () => this.removePlace(ob) }, '✕')],
        };
      }
      const i = index.get(ob);
      const M = MODELS[ob.type];
      const kids = kidsOf(ob).length;
      const tag = ob.type === 'camera' ? ob.params?.name ?? '' : ob.ref ? ob.ref : CHARACTERS[ob.type] ? (ob.type === 'squad' ? ob.params?.unit ?? 'team' : CHARACTERS[ob.type]) : ob.type === 'agentGroup' ? ob.params?.name ?? 'group' : kids ? `${kids} in it` : '';
      const name = ob.type === 'imported' ? (getEntry(ob.params?.id)?.name ?? (ob.params?.def ? `${ob.params.def.name ?? ob.params.name} (its copy)` : `Missing: ${ob.params?.name || 'model'}`)) : M?.label?.replace(/ \(.*\)$/, '') ?? ob.type;
      const cn = names[i];
      if (cn) return { id: `o:${i}`, icon: String(i + 1), label: `${cn.icon} ${cn.label}`, tag: cn.tag, title: `${i + 1}. ${cn.label}${cn.species && cn.own ? ` (${cn.species})` : ''}`, labelCls: i === this.sel ? 'on' : '', count: false, onClick: () => this.select(i, true), onContext: (ev) => this.objectMenu(ev, i), children: (ob.children ?? []).map(nodeOf) };
      return { id: `o:${i}`, icon: String(i + 1), label: ob.label || name, tag, labelCls: i === this.sel ? 'on' : '', count: false, onClick: () => this.select(i, true), onContext: (ev) => this.objectMenu(ev, i), children: (ob.children ?? []).map(nodeOf) };
    };
    // (three or more of one kind in a branch: a branch of their own, Window ×12)
    const byType = (c, kids) => {
      const by = new Map();
      for (const k of kids) by.set(k.label, [...(by.get(k.label) ?? []), k]);
      return [...by].flatMap(([label, L]) => (L.length >= 3 ? [{ id: `type:${c}:${label}`, label: `${label} ×${L.length}`, count: false, folded: L.length > 8, children: L }] : L));
    };
    // (the kind filter: only the animals, the people, the vehicles…; an object kept with what is in it, and one with a
    // kept one in it)
    const kind = this.kindFilter ?? 'all';
    const kept = (ob) => isPlace(ob) || objectKind(ob, outlinerCategory(ob)) === kind || (ob.children ?? []).some(kept);
    const cats = new Map();
    for (const ob of S.objects) {
      if (kind !== 'all' && !kept(ob)) continue;
      const c = outlinerCategory(ob);
      if (!cats.has(c)) cats.set(c, []);
      cats.get(c).push(nodeOf(ob));
    }
    const order = OUTLINER_CATS.map((c) => c[0]);
    const nodes = [...cats.entries()]
      .sort((a, b) => (order.indexOf(a[0]) + 1 || 99) - (order.indexOf(b[0]) + 1 || 99))
      .map(([c, kids]) => ({ id: `cat:${c}`, label: `${OUTLINER_CATS.find((q) => q[0] === c)?.[1] ?? ''} ${c}`.trim(), children: byType(c, kids) }));
    // (the world itself first: its properties when nothing is selected)
    nodes.unshift({ id: 'world', icon: '🌍', label: 'World', labelCls: this.sel < 0 ? 'on' : '', title: 'The world itself: its size, ground, weather, sky (the properties)', onClick: () => this.select(-1) });
    const tree = (this.outlinerTree = mountTree(list, nodes, { key: `outliner:${S.name ?? 'scene'}`, selected: this.sel >= 0 ? `o:${this.sel}` : 'world' }));
    o.firstChild?.append?.(treeTools(tree));
    this.starts?.sync();
    o.append(
      el(
        'select',
        { class: 'kindFilter', title: 'Only the objects of one kind in the list (animals, people, vehicles…)', onchange: (ev) => ((this.kindFilter = ev.target.value), this.refresh()) },
        ...OBJECT_KINDS.map(([k, label]) => el('option', { value: k, ...(k === kind ? { selected: true } : {}) }, label)),
      ),
    );
    if (!S.objects.length) list.append(el('p', { class: 'muted' }, 'No objects yet.'));
    else if (kind !== 'all' && !cats.size) list.append(el('p', { class: 'muted' }, 'None of this kind here.'));
    o.append(list);
    o.append(
      el(
        'div',
        { class: 'tools' },
        el('button', { class: 'add', onclick: () => this.showPalette() }, '+ Add'),
        el('button', { disabled: this.sel < 0, onclick: () => this.duplicate() }, 'Duplicate'),
        el('button', { disabled: this.sel < 0, onclick: () => this.remove() }, 'Delete'),
      ),
      el('div', { class: 'tools' }, el('button', { disabled: !this.undo.length, onclick: () => this.doUndo() }, '↶ Undo'), el('button', { disabled: !this.redo.length, onclick: () => this.doRedo() }, '↷ Redo')),
    );
    // in and out of other objects (it stays where it is in the world)
    const e = this.cur();
    const above = e && e.list[e.at - 1];
    if (e)
      o.append(
        el(
          'div',
          { class: 'tools' },
          el('button', { disabled: !above || isPlace(above), title: 'Put it into the object above it in the list (it moves and turns with that one)', onclick: () => this.moveIn() }, '⇥ Into the one above'),
          el('button', { disabled: e.parent < 0, title: 'Take it out of the object it is in', onclick: () => this.moveOut() }, '⇤ Out'),
        ),
      );
    if (this.sel >= 0) {
      const gm = (m, label, key) => el('button', { class: (this.gizmoMode ?? 'translate') === m ? 'on' : '', title: `${label} (${key})`, onclick: () => ((this.gizmoMode = m), this.placeGizmo(), this.refresh()) }, label);
      o.append(el('div', { class: 'tools gm' }, gm('translate', '✥ Move', 'G'), gm('rotate', '⟳ Turn', 'R')));
    }
    // the notes (editor/annotationsUi.js): filtered, a click goes there
    this.annotations?.listInto(o);
    foldHeadings(o, 'outliner.heads');
    this.buildProps();
    // (its folders open or closed as they were, per kind of object: ui/tree.js)
    rememberFolders(this.propsGui, 'props:' + (this.cur()?.node?.type ?? 'world'));
  }

  buildProps() {
    const C = this.ctx, S = C.scene;
    this.propsGui?.destroy();
    this.props.replaceChildren();
    const gui = (this.propsGui = new GUI({ container: this.props, title: 'Properties', width: 300 }));
    // the scene before any change made here: what undo goes back to
    this.pending = sceneText(S, C.weather());
    const e = this.cur();
    const ob = e?.node;
    const change = () => this.commit();
    // (the 🔌 Cable tool on: its settings here, not in the sub navigation: editor/cableTool.js, WP-CABLEUX)
    if (this.cable?.active) return void this.cable.folder(gui);
    // (the 💡 Light button on: the new light's settings here: editor/lightTool.js, WP-LIGHTUX)
    if (this.lightTool?.active) return void this.lightTool.folder(gui);
    if (!ob) {
      // nothing selected: the world itself
      const ws = S.world;
      gui.title('World');
      gui.add(S, 'name').name('Name').onFinishChange(() => this.refresh());
      gui.add(ws.size, '0', 2, 120, 0.1).name('Size X (m)').onFinishChange(change);
      gui.add(ws.size, '1', 1, 40, 0.1).name('Height (m)').onFinishChange(change);
      gui.add(ws.size, '2', 2, 120, 0.1).name('Size Z (m)').onFinishChange(change);
      gui.add(ws, 'h', 0.004, 0.5, 0.001).name('Voxel size (m)').onFinishChange(change);
      if (!ws.ground) ws.ground = 'soil';
      gui.add(ws, 'ground', MATERIAL_NAMES).name('Ground').onFinishChange(change);
      this.weatherFolder(gui, change);
      // (the fire at start: the sub navigation's 🔥 Fire at start, dropped in the screen, and its ⊘ none: FEAT-380)
      return;
    }
    const M = MODELS[ob.type];
    // (in another object: where it is in that one's frame)
    const pp = this.parentPose(e);
    const parentNode = e.parent >= 0 ? this.entries()[e.parent].node : null;
    const cn = this.objectNamesNow?.[this.sel] ?? objectNames([ob])[0];
    gui.title(`${this.sel + 1}. ${cn ? `${cn.icon} ${cn.label}` : M?.label ?? ob.type}${parentNode ? ` (in ${e.parent + 1}. ${MODELS[parentNode.type]?.label?.replace(/ \(.*\)$/, '') ?? parentNode.type})` : ''}`);
    const ws = S.world;
    const lim = Math.max(...ws.size);
    if (pp) {
      ob.x ??= 0;
      ob.z ??= 0;
    }
    gui.add(ob, 'x', pp ? -lim : 0, pp ? lim : ws.size[0], 0.01).name(pp ? 'X in its parent (m)' : 'X (m)').onFinishChange(change);
    gui.add(ob, 'z', pp ? -lim : 0, pp ? lim : ws.size[2], 0.01).name(pp ? 'Z in its parent (m)' : 'Z (m)').onFinishChange(change);
    // the height: metres above the ground layer (in another object: above its origin), or sitting
    // on what is under it ('auto'); the slider shows where a sitting object rests, and moving it
    // lifts the object off ('auto' off)
    const base = pp ? pp.oy : C.sim.world.h;
    const rest = () => {
      const v = +((C.sim.world.origins?.[this.sel]?.[1] ?? base) - base).toFixed(2);
      return pp ? v : Math.max(0, v);
    };
    const hy = {
      get auto() { return typeof ob.y !== 'number'; },
      set auto(on) { ob.y = on ? 'auto' : rest(); },
      get height() { return typeof ob.y === 'number' ? ob.y : rest(); },
      set height(v) { ob.y = v; },
    };
    gui.add(hy, 'auto').name('Sit on the ground (auto height)').onFinishChange(change);
    gui.add(hy, 'height', pp ? -ws.size[1] : 0, ws.size[1], 0.01).name(pp ? 'Height in its parent (m)' : 'Height (m)').onFinishChange(change);
    ob.rotation ??= 0;
    gui.add(ob, 'rotation', 0, 360, 1).name('Turn (°)').onFinishChange(change);
    // a tilt (about the model's own x and z), as the turn gizmo's red and blue rings make one
    const tilt = (k) => ({ get v() { return ob[k] ?? 0; }, set v(d) { if (d) ob[k] = d; else delete ob[k]; } });
    gui.add(tilt('tiltX'), 'v', -180, 180, 1).name('Tilt X (°)').onFinishChange(change);
    gui.add(tilt('tiltZ'), 'v', -180, 180, 1).name('Tilt Z (°)').onFinishChange(change);
    ob.ignite ??= false;
    if (!CHARACTERS[ob.type] && !M?.inert) gui.add(ob, 'ignite').name('Burning at start').onFinishChange(change);
    // (a film camera: its parameters in folders, its keyframes: editor/cinemaPanel.js)
    if (M?.paramGroups && ob.type === 'camera') return void this.cinema.folder(gui, ob);
    // (an animal's or a dog's gaits and clips, played here in place: FEAT-294, editor/creatureGaits.js)
    if (ob.type === 'animal' || ob.type === 'dog') this.gaitsFolder(gui, ob);
    const fp = gui.addFolder('Parameters');
    ob.params ??= {};
    // (a param's `group`: a folder of its own in Parameters, the first open, the others closed)
    const groups = {};
    const folderOf = (g) => {
      if (!g) return fp;
      // (open or closed as it was before the last change: editor/settingsPanel.js remember)
      if (!groups[g]) groups[g] = remember(fp.addFolder(g), `group:${ob.type}:${g}`, !Object.keys(groups).length);
      return groups[g];
    };
    // (the settings panels' readouts follow every change: weight and speeds, editor/settingsPanel.js)
    let refresh = () => {};
    const changed = () => (change(), refresh());
    // (a light: the one light panel, editor/lightPanel.js, shared with the 💡 Light button and human.html; live while it moves, kept when let go: WP-LIGHTUX)
    if (ob.type === 'light') {
      const i = this.sel;
      lightParamFolders(fp, ob.params, { folder: folderOf, onChange: () => this.lights.live(ob, i), onFinishChange: changed });
    }
    for (const [key, spec] of Object.entries(ob.type === 'light' ? {} : M?.params ?? {})) {
      if (spec.list) continue; // (a list: a panel of its own, below)
      ob.params[key] ??= spec.value;
      const f = folderOf(spec.group);
      let c;
      if (spec.options) c = f.add(ob.params, key, spec.options);
      else if (spec.color) c = f.addColor(ob.params, key);
      else if (typeof spec.value === 'boolean') c = f.add(ob.params, key);
      else if (typeof spec.value === 'string') c = f.add(ob.params, key);
      else c = f.add(ob.params, key, spec.min, spec.max, spec.step);
      // (the squad's size and roles change its makeup: the Men panel is made again)
      const makeup = (ob.type === 'squad' && ['size', 'droneOperator', 'flameTrooper'].includes(key)) || (ob.type === 'enemy' && key === 'loadout');
      c.name(spec.label ?? key).onFinishChange(makeup ? () => (change(), this.buildProps()) : changed);
    }
    // (a model whose shape is a baked file a parameter set, FEAT-200 WP-MODELFILES: which file these settings read, or
    // that they need a bake and the authoring script's command; its builder is no longer code)
    if (M?.fileStatus) {
      const st = { s: '' };
      const sc = fp.add(st, 's').name('Its file').disable();
      const show = () => {
        st.s = M.fileStatus({ ...defaultParams(ob.type), ...ob.params }, ws.h, typeof ob.y === 'number' ? ob.y : 0);
        sc.updateDisplay();
      };
      show();
      const r0 = refresh;
      refresh = () => (r0(), show());
    }
    // (a generator's parameters: the house's, PLAN3 HI. They are its file's (the entry's generator.params); a change
    // writes the file of the new ones (world/gen/building/houseGenerator.js generateHouse: /__dev/objects) and the scene names it)
    if (M?.generator) {
      const G = M.generator, fg = remember(gui.addFolder('House (writes its file)'), `group:${ob.type}:generator`, true);
      const holder = Object.fromEntries(Object.entries(G.params).map(([k, s]) => [k, buildingRig(ob.params.file)?.generator?.params?.[k] ?? s.value]));
      const status = { s: ob.params.file ?? '' };
      const regen = async () => {
        status.s = 'writing…';
        try {
          const r = await G.generate(holder);
          ob.params.file = r.id;
          status.s = r.id + (r.saved === false ? ` (this page only: ${r.error})` : '');
          change();
        } catch (e) {
          status.s = `not written: ${e?.message ?? e}`;
        }
        for (const c of fg.controllersRecursive?.() ?? []) c.updateDisplay?.();
      };
      for (const [key, spec] of Object.entries(G.params)) {
        let c;
        if (spec.options) c = fg.add(holder, key, spec.options);
        else if (typeof spec.value === 'boolean') c = fg.add(holder, key);
        else c = fg.add(holder, key, spec.min, spec.max, spec.step);
        c.name(spec.label ?? key).onFinishChange(regen);
      }
      fg.add(status, 's').name('Its file').disable();
    }
    if (ob.type === 'squad') refresh = squadFolders(gui, ob, change, () => this.buildProps(), { world: () => this.ctx.sim?.world, index: this.sel });
    else if (ob.type === 'enemy') refresh = guardFolders(gui, ob);
    if (ob.type === 'imported') {
      // a model from a real 3D file (library/models/imported.json): its library entry, or that it is missing
      const E = getEntry(ob.params.id);
      const copy = !E ? entryFor(ob.params) : null;
      const info = { s: E ? `${E.name} (${E.collision.mode}, ${E.shape?.size?.map((v) => v.toFixed(2)).join(' × ')} m)` : copy ? `${copy.name}: not in this browser’s library (the scene’s copy of its shape stands in)` : `Missing: "${ob.params.name || ob.params.id}" is not in this browser’s library` };
      gui.add(info, 's').name('Model').disable();
      // (its file's parameters: pose, place, shape, FEAT-227)
      if (E) fileParamsFolder(gui, ob, E, change);
      if (E) gui.add({ edit: () => this.editModel(E.id) }, 'edit').name('✎ Edit the model (object editor)');
      if (E) gui.add({ open: () => this.selectObject(E.id) }, 'open').name('📦 Open in Objects (sculpt, materials, export)');
      // (this copy's own vertex paint, FEAT-367: editor/vertexPaintBrush.js)
      gui.add({ vp: () => this.vpaintBrush.start() }, 'vp').name(ob.vpaint ? '🎨 Vertex paint (painted: this copy)…' : '🎨 Vertex paint (moss, dirt, damp, soot)…');
      gui.add({ lib: () => this.openLibrary() }, 'lib').name('📦 Model library');
    }
    if (ob.type === 'terrain') {
      this.terrain.folder(gui, ob, change);
      gui.add({ open: () => this.setMode('terrain') }, 'open').name('⛰ Open in Terrain mode (from above, brushes, roads)');
    }
    if (ob.type === 'cable') cableFolder(this, gui, ob, change); // (hooks, hanging, attach, and many cables at once: FEAT-398, 403, 404, 407)
    if (ob.type === 'curve') curveFolder(this, gui, ob, change); // (its points, and a cable along it: FEAT-395)
    this.patrol.folder(gui, ob); // (a squad's, a guard post's: its drawn patrol)
    if (ob.type === 'agentGroup' && ob.params?.groupId) gui.add({ open: () => this.selectGroup(ob.params.groupId) }, 'open').name('👥 Open the group in Groups');
    if (RIG_TYPES[ob.type] && rigTargetFor(ob)) gui.add({ rig: () => this.setMode('rig', this.rigTarget()) }, 'rig').name(RIG_BUTTON[RIG_TYPES[ob.type]]);
  }

  /**
   * The weather of where you are (the scene, or the zone): where it is (outdoors, indoors,
   * underground, a sealed cabin), whether it changes by itself, and only what applies there.
   * The same settings as Play's weather.
   */
  weatherFolder(gui, change) {
    const C = this.ctx;
    const place = C.place();
    const zoned = place !== C.scene;
    const fw = gui.addFolder(zoned ? `Weather: ${place.name ?? 'this zone'}` : 'Weather');
    const holder = { exposure: exposureOf(place) };
    fw.add(holder, 'exposure', Object.fromEntries(Object.entries(EXPOSURES).map(([k, v]) => [v, k])))
      .name('Where')
      .onFinishChange((v) => {
        place.exposure = v;
        // (its own air when it leaves the weather, the scene's weather when it comes out)
        if (v === 'outdoor') {
          if (zoned) delete place.weather;
        } else if (zoned) place.weather = Object.assign(defaultWeather(), INSIDE_AIR[v]);
        change();
        this.buildProps();
      });
    const W = C.weatherHere();
    if (holder.exposure !== 'outdoor') {
      fw.add(W, 'ambient', -20, 45, 0.5).name('Air (°C)').onFinishChange(change);
      fw.add(W, 'humidity', 0, 1, 0.01).name('Humidity').onFinishChange(change);
      return;
    }
    W.vary ??= 'fixed';
    fw.add(W, 'vary', Object.fromEntries(Object.entries(VARY).map(([k, v]) => [v, k]))).name('Changes by itself').onFinishChange(change);
    fw.add(W, 'ambient', -20, 45, 0.5).name('Air (°C)').onFinishChange(change);
    fw.add(W, 'humidity', 0, 1, 0.01).name('Humidity').onFinishChange(change);
    fw.add(W, 'windSpeed', 0, 35, 0.1).name('Wind (m/s)').onFinishChange(change);
    fw.add(W, 'windDir', 0, 360, 5).name('Wind towards (°)').onFinishChange(change);
    fw.add(W, 'rain', 0, 50, 0.5).name('Rain / snow (mm/h)').onFinishChange(change);
    fw.add(W, 'hail', 0, 60, 0.5).name('Hail (mm/h)').onFinishChange(change);
    fw.add((W.hailSize ??= 15, W), 'hailSize', 3, 120, 1).name('Hailstones (mm)').onFinishChange(change);
    fw.add(W, 'lightning', 0, 20, 0.5).name('Lightning (a minute)').onFinishChange(change);
    fw.add(W, 'fog', 0, 1, 0.01).name('Fog').onFinishChange(change);
    fw.add(W, 'sunshine', 0, 1, 0.05).name('Sunshine').onFinishChange(change);
    fw.add((W.clouds ??= -1, W), 'clouds', -1, 1, 0.05).name('Cloud cover (-1: by the sunshine)').onFinishChange(change);
    fw.add((W.cloudKind ??= 'auto', W), 'cloudKind', ['auto', 'cumulus', 'stratus', 'storm']).name('Clouds').onFinishChange(change);
    fw.add((W.cloudBase ??= 0, W), 'cloudBase', 0, 3000, 50).name('Cloud base (m, 0: by kind)').onFinishChange(change);
    fw.add(W, 'season', ['spring', 'summer', 'autumn', 'winter']).name('Season').onFinishChange(change);
    fw.add(W, 'snowCover', 0, 1.5, 0.05).name('Snow lying (m)').onFinishChange(change);
    fw.add(W, 'iceCover', 0, 0.6, 0.01).name('Ice on water (m)').onFinishChange(change);
    // (how fast ice and snow come and go: 1 unless the scene sets it, not written into it until changed)
    const speed = {
      get iceSpeed() {
        return W.iceSpeed ?? 1;
      },
      set iceSpeed(v) {
        W.iceSpeed = v;
      },
      get snowSpeed() {
        return W.snowSpeed ?? 1;
      },
      set snowSpeed(v) {
        W.snowSpeed = v;
      },
    };
    fw.add(speed, 'iceSpeed', 1, 2000, 1).name('Ice forms / melts faster (×)').onFinishChange(change);
    fw.add(speed, 'snowSpeed', 1, 600, 1).name('Snow builds / melts faster (×)').onFinishChange(change);
    for (const s of WATER_SETTINGS) fw.add((W[s.key] ??= defaultWeather()[s.key], W), s.key, s.min, s.max, s.step).name(s.label).onFinishChange(change);
    // the date, the time of day, the place on the Earth, the clock (sim/sky.js): as in Play
    skyFolder(fw, W, { finish: true, change: () => change() });
  }

  showPalette() {
    const p = this.palette;
    p.hidden = !p.hidden;
    if (p.hidden) return;
    p.replaceChildren(el('h3', {}, 'Add an object', el('button', { class: 'x', onclick: () => (p.hidden = true) }, '✕')));
    const sel = this.node();
    if (sel)
      p.append(
        el(
          'label',
          { class: 'inside', title: 'The new object goes into the selected one: it moves and turns with it' },
          el('input', { type: 'checkbox', checked: !!this.placeInside, onchange: (ev) => (this.placeInside = ev.target.checked) }),
          ` Put it inside ${this.sel + 1}. ${MODELS[sel.type]?.label?.replace(/ \(.*\)$/, '') ?? sel.type}`,
        ),
      );
    const seen = new Set();
    const add = (title, keys) => {
      const g = el('div', { class: 'grp' });
      for (const k of keys) {
        if (!MODELS[k] || seen.has(k)) continue;
        seen.add(k);
        g.append(el('button', { title: MODELS[k].about ?? MODELS[k].label, onclick: () => this.startPlacing(k) }, MODELS[k].label.replace(/ \(.*\)$/, '')));
      }
      if (g.children.length) p.append(el('h4', {}, title), g);
    };
    // models from real 3D files, and every model with a picture (editor/modelLibraryUi.js)
    p.append(el('button', { class: 'library', title: 'Your 3D files (glTF, GLB, OBJ): import, set up (size, collision, materials), place; the project models with pictures', onclick: () => ((p.hidden = true), this.openLibrary()) }, '📦 Model library (3D files)…'));
    // the Rig's selection (the top bar's 🦴 Rig): the character or vehicle being rigged, first
    const rt = RIG_PLACE[this.rigKind];
    // an agent of the library (the Rig's): a man as designed, placed as one guard (library/models/enemy.json agent)
    const ag = this.rigAgentDef();
    if (ag?.kind === 'human')
      p.append(el('h4', {}, 'From the Rig'), el('div', { class: 'grp' }, el('button', { class: 'fromRig', title: `${ag.name}, as designed in the Rig (${describeAgent(ag)}): click where he should go`, onclick: () => this.startPlacing('enemy', { count: 1, spread: 0.5, agent: agentToMan(ag, null, ensureLibrary()) }) }, `🦴 ${ag.name}`)));
    else if (rt && MODELS[rt])
      p.append(el('h4', {}, 'From the Rig'), el('div', { class: 'grp' }, el('button', { class: 'fromRig', title: `What the Rig has selected (${rigLabel(this.rigKind)}): click where it should go`, onclick: () => this.startPlacing(rt) }, `🦴 ${MODELS[rt].label.replace(/ \(.*\)$/, '')}`)));
    // the groups of the 👥 Groups library (ai/groups.js): one object each, its members in formation (library/models/agentGroup.json)
    const GL = ensureGroups();
    if (GL.length) {
      const g = el('div', { class: 'grp fromGroups' });
      for (const G of GL) g.append(el('button', { class: 'fromGroup', title: `${describeGroup(G, ensureLibrary())}: click where it should go`, onclick: () => this.startPlacing('agentGroup', groupParams(G, ensureLibrary(), { animSets: loadAnimSets() })) }, `${GROUP_KINDS[G.kind]?.icon ?? '👥'} ${G.name}`));
      p.append(el('h4', {}, 'From Groups'), g);
    }
    // the objects of the 📦 Objects library (the model library's entries): placed as imported objects of their id
    const OL = libraryEntries().filter((e) => e.shape).sort((a, b) => a.name.localeCompare(b.name));
    if (OL.length) {
      const g = el('div', { class: 'grp fromObjects' });
      for (const E of OL.slice(0, 60)) g.append(el('button', { class: 'fromObject', title: `${E.name} (${E.source}): click where it should go`, onclick: () => (rigAnimalParams(E) ? this.startPlacing('animal', { ...defaultParams('animal'), ...rigAnimalParams(E) }) : this.startPlacing('imported', importedParams(E))) }, `📦 ${E.name}`));
      p.append(el('h4', {}, 'From 📦 Objects'), g);
    }
    for (const [t, ks] of GROUPS) add(t, ks);
    add('Other', Object.keys(MODELS).filter((k) => k !== 'imported' && k !== 'agentGroup' && k !== 'cable')); // (an imported model: from the library; a cable: the 🔌 Cable tool)
    // (the library by category: each heading folds, as it was: ui/tree.js)
    foldHeadings(p, 'palette');
  }

  startPlacing(type, params = null) {
    this.cable?.cancel();
    this.placingParams = params;
    this.palette.hidden = true;
    this.placing = type;
    const what = type === 'imported' && params?.id ? getEntry(params.id)?.name ?? 'model' : MODELS[type].label.replace(/ \(.*\)$/, '').toLowerCase();
    this.setHint(`Click where the ${what} should go (Esc: cancel)`);
    this.ctx.view.renderer.domElement.style.cursor = 'crosshair';
  }

  /* ---------------- selection and the gizmo ---------------- */
  clickView(e) {
    const C = this.ctx;
    // drawing a cable: the click adds a point on the geometry (editor/cableTool.js, FEAT-394)
    // the 💡 Light button on: the click places a light (editor/lightTool.js, WP-LIGHTUX)
    if (!this.placing && this.lightTool.click(e)) return;
    if (!this.placing && this.cable.click(e)) return;
    // a note's pin opened, or the 📌 Note tool's click (editor/annotationsUi.js)
    if (!this.placing && this.annotations?.click(e)) return;
    // drawing a patrol: the click is a point of it (editor/patrolPanel.js)
    if (!this.placing && this.patrol.click(e)) return;
    // a film camera (drawn, no voxels): picked by what is drawn
    if (!this.placing && this.cinema.click(e)) return;
    // a light (no voxels): picked by its icon (editor/lightMarkers.js, WP-LIGHTUX)
    if (!this.placing && this.lights.click(e)) return;
    // a curve (no voxels): picked by its line (editor/curveMarkers.js, WP-CABLES3)
    if (!this.placing && this.curves.click(e)) return;
    // a world of places: a click on another place's box or name goes there
    if (!this.placing && C.pickPlace?.(e)) return;
    const hit = C.view.pick(e.clientX, e.clientY);
    if (this.placing) {
      if (!hit) return;
      const type = this.placing;
      this.placing = null;
      C.view.renderer.domElement.style.cursor = '';
      const M = MODELS[type];
      let o = { type, params: { ...defaultParams(type), ...(this.placingParams ?? {}) }, x: +hit.point[0].toFixed(2), z: +hit.point[2].toFixed(2), rotation: 0, ignite: false };
      // on a deck, a roof or a hill: stand on what you clicked
      if (hit.point[1] > C.sim.world.h * 1.5) o.y = +hit.point[1].toFixed(2);
      // a place (a room of its own) is made by its model; an object of objects comes with what
      // is in it (the carrier: its jets, its below deck), its places named apart from the others
      if (M.create) o = M.create(o);
      // ground (a terrain) covers the world it is put in
      if (M.ground && !this.placeInside) {
        const [sx, , sz] = C.scene.world.size;
        Object.assign(o, { x: sx / 2, z: sz / 2 });
        delete o.y;
        Object.assign(o.params, { width: sx, depth: sz });
      }
      if (M.children) o.children = M.children(o.params);
      // a structure of the water works dropped near a water path: on it, following it (FEAT-235 W2, world/gen/terrain/pathStructures.js)
      const onPath = onPathKind(type) && !this.placeInside ? linkToPath(C.scene.objects, o, C.sim.world.h) : null;
      uniquifyPlaces(o, placeKeys(C.scene));
      this.snapshot();
      // inside the selected object: in its frame
      const into = this.placeInside ? this.cur() : null;
      const pose = into && C.sim.world.objectTree?.[this.sel]?.pose;
      if (pose) {
        const l = toLocal(pose, { x: o.x, z: o.z, oy: C.sim.world.h + (typeof o.y === 'number' ? o.y : 0), rotation: 0 });
        Object.assign(o, { x: l.x, z: l.z, y: l.y, rotation: l.rotation });
        if (l.tiltX) o.tiltX = l.tiltX;
        if (l.tiltZ) o.tiltZ = l.tiltZ;
        (into.node.children ??= []).push(o);
      } else if (M.ground) {
        // ground (a terrain): first, so what is built after it stands on it; what stood on the
        // world's ground now sits on the terrain (y 'auto')
        for (const q of C.scene.objects) if (!isPlace(q) && q.y === undefined) q.y = 'auto';
        C.scene.objects.unshift(o);
      } else C.scene.objects.push(o);
      this.selectNode(o);
      this.rebuild();
      this.setHint(onPath ? `Placed on the water path “${onPath.path}”, ${onPath.s} m along it: it takes the path's width and follows it when the path is edited (drag it along the path; off it, it lets go).` : 'Placed. Drag the arrows to move it, the ring to turn it.');
      return;
    }
    if (!hit) return this.select(-1);
    const w = C.sim.world;
    const entries = this.entries();
    let k = hit.voxel >= 0 ? w.owner[hit.voxel] : -1;
    // characters have no voxels: the nearest one to the spot clicked, within a metre and a half
    if (k < 0 || !entries[k]) {
      let best = 1.5;
      entries.forEach(({ node: o }, i) => {
        if (!CHARACTERS[o.type] && !STIRRERS[o.type]) return;
        const at = w.objectTree?.[i]?.rec ?? o;
        const d = Math.hypot(at.x - hit.point[0], at.z - hit.point[2]) - (STIRRERS[o.type] ? 1.5 : 0);
        if (d < best) (best = d), (k = i);
      });
    }
    // (on a terrain: the topmost of its areas there is picked)
    if (entries[k]?.node.type === 'terrain') this.terrain.pickAt(k, hit.point);
    this.select(entries[k] ? k : -1, true);
  }

  select(i, fromUser = false) {
    // (a gait previewed on another object: stopped, FEAT-294)
    if (this.preview && i !== this.sel) this.stopGait(false);
    this.terrain.selectObject(i, this.sel);
    this.patrol.selectObject(i, this.sel);
    this.sel = i;
    const on = this.mode === 'edit' && i >= 0;
    this.gizmo.enabled = on;
    this.gizmoHelper.visible = on;
    // (a film camera is drawn as one: no box round it)
    this.box.visible = on && this.node()?.type !== 'camera' && this.node()?.type !== 'light';
    if (on) this.placeGizmo();
    else this.terrain.drawOutlines();
    this.patrol.draw();
    this.cinema.draw();
    this.lights?.draw();
    this.curves?.draw();
    if (fromUser || this.mode === 'edit') this.refresh();
    if (this.mode === 'terrain') this.terrainMode.refresh();
  }

  /** The stand-in at the selected object, and the box round its voxels. */
  placeGizmo() {
    const C = this.ctx, e = this.cur(), o = e?.node;
    if (!o) return;
    // (a terrain's picked area: the gizmo on it)
    if (this.terrain.placeGizmo()) return;
    const w = C.sim.world;
    // (where it is in the world: a child's record there, from its parent's)
    const rec = w.objectTree?.[this.sel]?.rec ?? o;
    // its voxels' extent (and those of what is in it)
    const b = this.box.box.makeEmpty();
    const own = w.owner, N = own.length;
    let n = 0;
    for (let i = 0; i < N; i++)
      if (own[i] >= this.sel && own[i] < e.end && w.mat[i] !== 0) {
        const [x, y, z] = w.coords(i);
        const c = w.center(x, y, z);
        b.expandByPoint(new THREE.Vector3(c[0], c[1], c[2]));
        n++;
      }
    this.box.voxels = n;
    if (!n) b.setFromCenterAndSize(new THREE.Vector3(rec.x, (w.origins?.[this.sel]?.[1] ?? (typeof rec.y === 'number' ? rec.y : 0)) + 0.9, rec.z), new THREE.Vector3(1.2, 1.8, 1.2));
    else b.expandByScalar(w.h / 2);
    // at the model's origin, where the voxelizer put it (on what it sits on, or at its height),
    // turned and tilted as the voxelizer turns it
    const pose = recordToPose(rec, { h: w.h, originY: w.origins?.[this.sel]?.[1] });
    this.pivot.position.set(pose.x, pose.y, pose.z);
    this.pivot.rotation.set(pose.rx, pose.ry, pose.rz, 'YXZ');
    this.pivot.updateMatrixWorld();
    this.gizmo.setMode(this.gizmoMode ?? 'translate');
    // the arrows move in the world; the rings turn the object in its own frame (green: turn,
    // red and blue: tilt), so a turned object tilts about its own axes
    this.gizmo.setSpace(this.gizmo.mode === 'rotate' ? 'local' : 'world');
    // (a modular kit piece on its grid, FEAT-367: objects/vertexPaint.js kitSnapOf)
    const snap = o.type === 'imported' && e.parent < 0 ? kitSnapOf(getEntry(o.params?.id)) : null;
    this.gizmo.setTranslationSnap(snap ? snap.step : null);
    this.gizmo.setRotationSnap(snap ? THREE.MathUtils.degToRad(snap.turn) : null);
    this.gizmo.showX = this.gizmo.showY = this.gizmo.showZ = true;
  }

  /** The stand-in's pose: { x, y, z } and its Euler angles (order 'YXZ', radians). */
  pivotPose() {
    const p = this.pivot.position;
    const e = new THREE.Euler().setFromQuaternion(this.pivot.quaternion, 'YXZ');
    return { x: p.x, y: p.y, z: p.z, rx: e.x, ry: e.y, rz: e.z };
  }

  applyGizmo() {
    const C = this.ctx, e = this.cur(), o = e?.node;
    if (!o) return;
    if (this.terrain.applyGizmo(this.pivotPose(), this.dragStart)) return void (this.dragStart = null);
    const w = C.sim.world;
    const rec = w.objectTree?.[this.sel]?.rec ?? o;
    let fields = poseToRecord(rec, this.pivotPose(), { start: this.dragStart, size: C.scene.world.size, h: w.h });
    this.dragStart = null;
    // in another object: back into its parent's frame
    const pp = this.parentPose(e);
    if (pp) {
      const climbed = fields.y !== rec.y;
      const oy = typeof fields.y === 'number' ? fields.y + w.h : w.origins?.[this.sel]?.[1] ?? pp.oy;
      const l = toLocal(pp, { x: fields.x, z: fields.z, oy, rotation: fields.rotation, tiltX: fields.tiltX, tiltZ: fields.tiltZ });
      fields = { x: l.x, z: l.z, y: o.y === 'auto' && !climbed ? 'auto' : l.y, rotation: l.rotation, tiltX: l.tiltX, tiltZ: l.tiltZ };
      if (o.y === undefined && !climbed && Math.abs(l.y) < 1e-3) fields.y = undefined;
    }
    // (a modular kit piece on its grid: x and z to its step, its turn by quarters, FEAT-367)
    const snap = !pp && o.type === 'imported' ? kitSnapOf(getEntry(o.params?.id)) : null;
    if (snap) fields = snapRecord(fields, snap);
    if (Object.entries(fields).every(([k, v]) => (k === 'rotation' ? o[k] ?? 0 : o[k]) === v)) return;
    this.snapshot();
    applyRecord(o, fields);
    // (cable source nodes and object hooks follow the objects they are attached to: FEAT-395..398)
    if (!pp) resolveCableSources(C.scene, w.h);
    // (a water structure dragged: on the path nearest where it was let go, at its place along it; far from any, free:
    // FEAT-235 W2, world/gen/terrain/pathStructures.js; a spout or a tipping trough on its bank, its side kept: WP-W5)
    if (!pp && onPathKind(o.type) && C.scene.objects.includes(o)) {
      const was = o.onPath?.path;
      const link = linkToPath(C.scene.objects, o, w.h);
      if (link || was) this.setHint(link ? `On the water path “${link.path}”, ${link.s} m along it.` : 'Off the water path: it stands where you put it.');
    }
    this.rebuild();
  }

  /* ---------------- changes ---------------- */
  /** A change made in the properties (already written): keep the state before for undo, rebuild. */
  commit() {
    if (this.pending) {
      this.undo.push(this.pending);
      this.redo.length = 0;
    }
    this.pending = null;
    this.rebuild();
  }
  /** A change that needs no rebuild of the world (a camera's lens, the movie): undo kept, the drawing redone. */
  commitLight() {
    const C = this.ctx;
    if (this.pending) {
      this.undo.push(this.pending);
      this.redo.length = 0;
    }
    this.pending = sceneText(C.scene, C.weather());
    this.cinema.draw();
  }
  /** The scene as it is now (as undo keeps it). */
  state() {
    const C = this.ctx;
    return sceneText(C.scene, C.weather());
  }
  /** The scene as it is now, for undo (before a change). */
  snapshot() {
    const C = this.ctx;
    this.undo.push(sceneText(C.scene, C.weather()));
    if (this.undo.length > 60) this.undo.shift();
    this.redo.length = 0;
    this.syncUndo?.();
    this.files?.changed(); // (unsaved: the • in the bar, asked before New and Open)
    // (a version of its own every few minutes of editing: editor/versions.js)
    this.versions?.maybeAuto(this.versionKey(), this.undo[this.undo.length - 1]).catch(() => {});
  }
  restore(json) {
    const C = this.ctx;
    // (a brush stroke on a taken-over ground undone or redone: that ground laid again where it
    // changed, not the scene rebuilt: editor/terrainMode.js quickRestore)
    if (this.mode === 'terrain' && this.terrainMode.quickRestore(json)) return;
    const d = JSON.parse(json);
    if (C.scene.zones) d.zone = C.scene.zone;
    C.load(d, false);
    C.state.running = this.mode === 'play';
    this.select(Math.min(this.sel, this.entries().length - 1));
  }
  /**
   * An undo step that is not the scene (an edit of the agents' or the clips' library by the
   * assistant: editor/assistantApi.js): { label, undo(), redo() }, on the same stack as the scene's.
   */
  pushUndo(entry) {
    this.undo.push(entry);
    if (this.undo.length > 60) this.undo.shift();
    this.redo.length = 0;
    this.syncUndo?.();
  }
  /** The top bar's Undo and Redo buttons lit when their stacks have a step. */
  syncUndo() {
    this.topBar?.setUndo?.(this.undo.length > 0, this.redo.length > 0);
  }
  doUndo() {
    const C = this.ctx;
    if (!this.undo.length) return;
    if (typeof this.undo[this.undo.length - 1] === 'object') {
      const e = this.undo.pop();
      e?.undo?.();
      this.redo.push(e);
      this.syncUndo?.();
      return;
    }
    this.redo.push(sceneText(C.scene, C.weather()));
    this.restore(this.undo.pop());
    this.syncUndo?.();
    this.files?.changed();
  }
  doRedo() {
    const C = this.ctx;
    if (!this.redo.length) return;
    if (typeof this.redo[this.redo.length - 1] === 'object') {
      const e = this.redo.pop();
      e?.redo?.();
      this.undo.push(e);
      this.syncUndo?.();
      return;
    }
    this.undo.push(sceneText(C.scene, C.weather()));
    this.restore(this.redo.pop());
    this.syncUndo?.();
    this.files?.changed();
  }
  /**
   * The place started again from the scene as edited. o.later (a group placed: WP-PLACEFAST): its world built in a
   * worker (main.js restart, ui/rebuildAhead.js), the one as it was drawn till then; rebuilt() once it is in.
   */
  rebuild(o = null) {
    const C = this.ctx;
    this.stopGait(false);
    // (the structures on water paths placed by their paths in the editor's own scene too, not only in the copy a
    // worker builds: their gizmo, their saved place; FEAT-235 W2)
    if (C.scene?.objects) followPaths(C.scene.objects, C.scene.world?.h ?? 0.1);
    // (a baked city following its terrain's edits: a block's area moved, its buildings with it; a street redrawn, the
    // junctions its people and cars go by, its pavements and trees; a block turned or resized; the railway's tracks with
    // its rail routes, the scene's line: FEAT-269, src/world/gen/city/cityFollow.js, WP-PORTROUTES)
    const zd = C.scene?.zones?.[C.scene.zone];
    const zc = (zd ?? C.scene)?.city;
    if (zc && C.scene?.objects) followCity({ objects: C.scene.objects, city: zc, origin: zd?.origin }, { railways: C.scene.railways, key: C.scene.zone });
    // (a group's home round it and a patrol area drawn in its frame made places in the world, so saved: FEAT-232,
    // ai/placeConvert.js; not the patrol area being drawn now, editor/patrolPanel.js: made one when it is done)
    if (C.scene?.objects) toWorldAreas(C.scene, { skip: (node) => this.patrol?.drawingArea?.(node) });
    C.restart(o?.later ? { later: true, then: () => this.rebuilt() } : undefined);
    C.state.running = this.mode === 'play';
    this.select(this.sel);
  }
  /** The place's world built in the background is in (rebuild's o.later): the selection's gizmo and box on it. */
  rebuilt() {
    const C = this.ctx;
    C.state.running = this.mode === 'play';
    if (this.sel >= 0) this.select(this.sel);
  }
  duplicate() {
    const C = this.ctx, e = this.cur();
    if (!e) return;
    this.snapshot();
    // (with what is in it; its places under names of their own)
    const c = stripUids(JSON.parse(JSON.stringify(e.node))); // (another object: the notes stay with the first)
    const [sx, , sz] = C.scene.world.size;
    if (e.parent < 0) {
      c.x = +Math.min(sx, (c.x ?? sx / 2) + 1).toFixed(2);
      c.z = +Math.min(sz, (c.z ?? sz / 2) + 1).toFixed(2);
    } else {
      c.x = +((c.x ?? 0) + 1).toFixed(2);
      c.z = +((c.z ?? 0) + 1).toFixed(2);
    }
    uniquifyPlaces(c, placeKeys(C.scene));
    e.list.splice(e.at + 1, 0, c);
    this.selectNode(c);
    this.rebuild();
  }
  remove() {
    const e = this.cur();
    if (!e) return;
    this.snapshot();
    // (and what is in it)
    e.list.splice(e.at, 1);
    this.sel = -1;
    this.rebuild();
  }
  /** Delete a place in an object (and all in it). */
  async removePlace(pl) {
    const find = (list) => {
      for (const n of list ?? []) {
        if (n === pl) return list;
        const r = find(kidsOf(n));
        if (r) return r;
      }
      return null;
    };
    const list = find(this.ctx.scene.objects);
    if (!list || !(await askConfirm(`Delete "${pl.name ?? pl.key}" and everything in it?`, { ok: 'Delete', danger: true }))) return;
    this.snapshot();
    list.splice(list.indexOf(pl), 1);
    this.sel = -1;
    this.rebuild();
  }
  /**
   * An object's record put into another frame, where it is in the world staying as it is: rec its
   * record in the world (world.objectTree), originY its origin's height there; pose the frame of
   * the object it goes into (null: the world's own).
   */
  reframe(n, rec, originY, pose) {
    const h = this.ctx.sim.world.h;
    const r3 = (v) => +v.toFixed(3);
    let f;
    if (!pose) f = { x: r3(rec.x), z: r3(rec.z), y: n.y === 'auto' ? 'auto' : r3(originY - h), rotation: rec.rotation ?? 0, tiltX: rec.tiltX, tiltZ: rec.tiltZ };
    else {
      const l = toLocal(pose, { x: rec.x, z: rec.z, oy: originY, rotation: rec.rotation, tiltX: rec.tiltX, tiltZ: rec.tiltZ }, 3);
      f = { ...l, y: n.y === 'auto' ? 'auto' : l.y };
    }
    applyRecord(n, f);
  }
  /** Put the selected object into the one above it in the list (it moves and turns with that one from now on). */
  moveIn() {
    const C = this.ctx, e = this.cur();
    const into = e && e.list[e.at - 1];
    if (!into || isPlace(into)) return;
    const w = C.sim.world;
    const pose = w.objectTree?.[this.entries().findIndex((q) => q.node === into)]?.pose;
    const rec = w.objectTree?.[this.sel]?.rec;
    this.snapshot();
    e.list.splice(e.at, 1);
    if (pose && rec) this.reframe(e.node, rec, w.origins[this.sel][1], pose);
    (into.children ??= []).push(e.node);
    this.selectNode(e.node);
    this.rebuild();
  }
  /**
   * A placed animal's or dog's gaits and clips (FEAT-294): walk, trot, canter, gallop, its idle and its acts, as its
   * body's rig lists them (editor/creatureGaits.js gaitsOf), each played on its creatures in place at the speed set;
   * ■ Stop gives them back their pose. A preview: the world does not run, the scene is not changed (no undo step).
   */
  gaitsFolder(gui, ob) {
    const C = this.ctx, i = this.sel;
    let saved = null;
    try {
      saved = clipsFor(ob.type === 'dog' ? 'dog:' + (ob.params?.breed ?? 'shepherd') : ob.params?.body ? 'entry:' + ob.params.body : 'species:' + (ob.params?.species ?? 'cat'));
    } catch {
      saved = null;
    }
    const G = gaitsOf(ob, saved);
    if (!G.items.length) return;
    const f = remember(gui.addFolder('▶ Gaits & moves'), 'gaits:' + ob.type, true);
    const P = this.preview?.owner === i ? this.preview.P : null;
    const n = creaturesOf(C.sim?.world, i).length;
    const st = { speed: this.previewRate ?? 1 };
    f.add(st, 'speed', 0.1, 3, 0.05)
      .name('Speed (× its own)')
      .onChange((v) => {
        this.previewRate = v;
        this.preview?.P.setRate(v);
      });
    for (const it of G.items) f.add({ go: () => this.playGait(it) }, 'go').name(`${P?.item.id === it.id ? '▶▶ ' : '▶ '}${it.label}${it.gait ? ` · ${Math.round(it.speed * 10) / 10} m/s` : ''}`);
    f.add({ stop: () => this.stopGait() }, 'stop').name(P ? `■ Stop ${P.item.label.toLowerCase()} (back to its pose)` : '■ Stop').disable(!P);
    if (!n) f.add({ none: 'none in the world yet' }, 'none').name('Plays on').disable();
  }
  /** Its gait or clip played on the selected object's creatures, in place (no undo step, nothing saved). */
  playGait(item) {
    const w = this.ctx.sim?.world;
    this.stopGait(false);
    const P = startPreview(w, this.sel, item, this.previewRate ?? 1);
    this.preview = { owner: this.sel, P };
    this.setHint?.(P.count ? `${item.label}: played in place (${P.count} of them); ■ Stop gives them back their pose. Nothing in the scene is changed.` : 'None of them in the world to play it on (built yet?).');
    this.redrawProps();
    return P;
  }
  /** The preview stopped: each creature back to what it had (its pose). */
  stopGait(redraw = true) {
    if (!this.preview) return false;
    this.preview.P.stop();
    this.preview = null;
    if (redraw) this.redrawProps();
    return true;
  }
  /** The properties drawn again (the playing one marked), their folders as they were. */
  redrawProps() {
    if (this.mode !== 'edit' || !this.props) return;
    this.buildProps();
    rememberFolders(this.propsGui, 'props:' + (this.cur()?.node?.type ?? 'world'));
  }
  /**
   * An object's menu in the outliner (right-click its row; PLAN3 GA, ui/contextMenu.js): rename, duplicate,
   * focus the view on it, into the one above or out (its group in the tree), delete.
   */
  objectMenu(ev, i) {
    this.select(i, true);
    const e = this.cur();
    if (!e) return null;
    const above = e.list[e.at - 1];
    const ob = e.node;
    return openContextMenu({
      x: ev.clientX,
      y: ev.clientY,
      title: (this.objectNamesNow?.[i] ?? objectNames([ob])[0])?.label ?? (ob.label || MODELS[ob.type]?.label?.replace(/ \(.*\)$/, '') || ob.type),
      items: [
        { label: '✎ Rename…', title: 'Its name in the outliner (empty: its kind again)', action: () => this.renameObject(i) },
        { label: 'Duplicate', key: 'Ctrl+D', action: () => this.duplicate() },
        { label: '⌖ Focus', title: 'The view turned to it, all of it in the view', action: () => this.focusObject() },
        // (FEAT-360: an agent's face framed as the Rig's face test frames it (🎥 Up front); ↩ the camera back)
        { label: '🙂 Face', disabled: !peopleOf(this.ctx.sim?.world, i, e.end).length, title: 'The camera up front to his face, framed as the Rig\'s face test frames it (↩ Back from the face: the camera where it was)', action: () => this.focusFace() },
        ...(this.faceWas ? [{ label: '↩ Back from the face', title: 'The camera where it was before 🙂 Face', action: () => this.faceBack() }] : []),
        // (FEAT-338, WP-TRACK2: set on someone's signs in the running world, editor/trackMenu.js)
        ...(peopleOf(this.ctx.sim?.world, i, e.end).length ? [{ label: '🐾 Track…', title: 'He tracks you, another person, a dog or a beast in the running world: on their signs (scent, prints, grass, blood…) by his Tracking, to their end or to them', action: () => import('./trackMenu.js').then((M) => M.trackMenu(this, ev, i)) }] : []),
        // (FEAT-316, WP-PROPPLAY: a Rig clip keyed with objects played by him on the placed ones, editor/benchPlayMenu.js)
        ...(peopleOf(this.ctx.sim?.world, i, e.end).length ? [{ label: '🎬 Play clip with its objects…', title: 'A 🦴 Rig clip keyed with 📦 objects (a pick-up of a crate) played by him in the world on the placed ones: he walks there, picks it up, carries it and puts it down, his own AI held off meanwhile', action: () => import('./benchPlayMenu.js').then((M) => M.benchPlayMenu(this, ev, i)) }] : []),
        '-',
        // (the coating brushes, FEAT-309/FEAT-326: brushed on part of it, only where the brush passes; a library object's own coatings (every copy) in 📦 Objects)
        { label: '🌿 Ivy brush on it…', title: 'A brush on it here: drag over the part to coat (the ring is the brush’s footprint); ivy only where brushed, climbable where it covers a wall area big enough. Kept with this copy in the scene (a code-built object too).', action: () => this.coatInObjects('ivy') },
        { label: '🪨 Boulders brush on it…', title: 'A brush on it here: drag where boulders lie against it or on it; only where brushed. Kept with this copy in the scene.', action: () => this.coatInObjects('boulders') },
        // (vertex paint on this copy, FEAT-367: editor/vertexPaintBrush.js)
        ...(ob.type === 'imported' ? [{ label: '🎨 Vertex paint…', title: 'Moss, dirt, damp and soot painted on this copy’s own vertices (the brush, or ✦ by rules); the library object stays as it is', action: () => (this.sel !== i && this.select(i, true), this.vpaintBrush.start()) }] : []),
        ...(ob.type === 'imported' && getEntry(ob.params?.id) ? [{ label: '📦 Coat it in Objects (every copy)…', title: 'Opens it in 📦 Objects › Materials › Coatings: the coating painted there is saved with the object, so every copy has it', action: () => this.coatInObjects('ivy', { objects: true }) }] : []),
        '-',
        { label: '⇥ Into the one above', disabled: !above || isPlace(above), title: 'Put it into the object above it in the list (it moves and turns with that one)', action: () => this.moveIn() },
        { label: '⇤ Out', disabled: e.parent < 0, title: 'Take it out of the object it is in', action: () => this.moveOut() },
        '-',
        { label: 'Delete', key: 'Del', danger: true, action: () => this.remove() },
      ],
    });
  }
  /** The selected object's name in the outliner (asked); empty: its kind's again. One undo step. */
  renameObject(i = this.sel, to = undefined) {
    const e = i >= 0 ? this.entries()[i] : null;
    if (!e) return false;
    const ob = e.node;
    const name = to ?? globalThis.prompt?.('Its name in the outliner (empty: its kind)', ob.label ?? '');
    if (name == null) return false;
    this.snapshot();
    if (name.trim()) ob.label = name.trim();
    else delete ob.label;
    this.refresh();
    this.files?.changed?.();
    return true;
  }
  /**
   * The view turned to the selected object, all of it in the view (FEAT-266, FEAT-310): its bounds now as drawn (a
   * ship's frame where she sails, a kraken's body and arms, a creature where it went: editor/focusFrame.js), the
   * camera outside them at the distance that fits their sphere into the field of view, looking at the middle; all
   * of it under the sea (a kraken lurking): the camera under the sea too, the water's murk thinned to see it
   * (view.murkCap). Then followed as it moves (followFocus), till another object is picked or the view leaves Edit.
   */
  focusObject() {
    const V = this.ctx.view, w = this.ctx.sim?.world, e = this.cur();
    if (this.sel < 0 || !V?.controls || !w || !e) return false;
    this.placeGizmo();
    const vb = this.box.box;
    const vox = this.box.voxels > 0 && !vb.isEmpty() ? { min: vb.min.toArray(), max: vb.max.toArray() } : null;
    let B = liveBounds(w, this.sel, e.end, vox);
    if (!B && !vb.isEmpty()) B = { min: vb.min.toArray(), max: vb.max.toArray() };
    if (!B) return false;
    // (framed in the box's frame, the world's: the sea's level is in it; then into the view's, a place's set in the world of places)
    const P = this.box.parent;
    P?.updateMatrixWorld();
    const toView = (p) => (P ? new THREE.Vector3(...p).applyMatrix4(P.matrixWorld).toArray() : p);
    const fromView = (p) => (P ? P.worldToLocal(new THREE.Vector3(...p)).toArray() : p);
    const cam = V.camera;
    const c0 = fromView(cam.position.toArray()), t0 = fromView(V.controls.target.toArray());
    const d = [c0[0] - t0[0], c0[1] - t0[1], c0[2] - t0[2]];
    const f = focusView(B, d, cam.fov ?? 50, cam.aspect ?? 1, { sea: w.sea?.level ?? null });
    V.controls.target.set(...toView(f.target));
    cam.position.set(...toView(f.position));
    // (far enough to see it all, and room to zoom out from there)
    const far = f.distance + f.radius * 2;
    if (cam.far < far) cam.far = far;
    if (V.controls.maxDistance < f.distance * FOCUS_RULES.farTimes) V.controls.maxDistance = f.distance * FOCUS_RULES.farTimes;
    cam.updateProjectionMatrix?.();
    V.controls.update?.();
    V.murkCap = f.murk;
    // (what moves of it: its live bounds, followed; a thing of voxels only stays where it is)
    this.focusOn = { sel: this.sel, end: e.end, mid: boxMiddle(liveBounds(w, this.sel, e.end)) };
    return true;
  }
  /**
   * 🙂 Face (FEAT-360, WP-FACELAB; the user: "the quick lab should happen via editor camera focus"): the selected agent's face
   * framed as the Rig's face test frames it (rig/faceTest.js faceFrame, faceTest.json frame: the face's middle on his head,
   * operator/rig.js headPoint, the brow to the chin three quarters of the view's height), from his front; the camera where it
   * was kept for ↩ Back (faceBack). His figure must be drawn (the view's people, render/enemies.js's pool); a man too far to
   * be drawn yet: framed whole (⌖ Focus) instead (🙂 Face again once he is near). → 'face' | 'whole' | false.
   */
  async focusFace() {
    const V = this.ctx.view, w = this.ctx.sim?.world, e = this.cur();
    if (this.sel < 0 || !V?.controls || !w || !e) return false;
    const P = peopleOf(w, this.sel, e.end)[0];
    if (!P) return false;
    const f = V.enemies?.pool?.of?.(P);
    if (!f?.bones?.head || f.group?.visible === false) {
      this.focusObject();
      return 'whole';
    }
    const { faceFrame, FACE_TEST } = await import('../rig/faceTest.js');
    const cam = V.camera;
    f.group.updateMatrixWorld(true);
    const M = FACE_TEST.frame.middle;
    const mid = typeof f.headPoint === 'function' && M ? f.headPoint(M[0], M[1], M[2]) : f.bones.head.getWorldPosition(new THREE.Vector3());
    const lift = typeof f.headPoint === 'function' && M ? 0 : FACE_TEST.frame.lift;
    const front = new THREE.Vector3(0, 0, 1).applyQuaternion(f.group.getWorldQuaternion(new THREE.Quaternion())).setY(0).normalize();
    const F = faceFrame(mid.toArray(), front.toArray(), { fov: cam.fov ?? 50, aspect: cam.aspect ?? 1, lift, pitch: FACE_TEST.frame.pitch });
    if (!this.faceWas) this.faceWas = { p: cam.position.clone(), t: V.controls.target.clone() };
    this.focusOn = null;
    V.controls.target.fromArray(F.target);
    cam.position.fromArray(F.position);
    if (cam.near > F.dist * 0.2) (cam.near = Math.max(0.01, F.dist * 0.2)), cam.updateProjectionMatrix?.();
    V.controls.update?.();
    return 'face';
  }
  /** ↩ Back from the face (FEAT-360): the camera where it was before 🙂 Face. */
  faceBack() {
    const V = this.ctx.view, W = this.faceWas;
    if (!W || !V?.controls) return false;
    V.camera.position.copy(W.p);
    V.controls.target.copy(W.t);
    V.controls.update?.();
    this.faceWas = null;
    return true;
  }
  /**
   * Each frame (main.js, `on`: Edit world, not walking nor in a movie): the object focused followed as it moves (a
   * ship as she sails, a creature as it swims): the orbit's target and the camera carried by its middle's step, so
   * the angle and distance you take with the mouse are kept. → whether it follows (main.js then leaves its "follow
   * the battle" off). Another object picked, or the view out of Edit: let go, the water's murk as it was.
   */
  followFocus(dt, on = true) {
    const F = this.focusOn, V = this.ctx.view, w = this.ctx.sim?.world;
    if (!F) return false;
    const e = this.cur();
    if (!on || !w || !V?.controls || this.sel !== F.sel || e?.end !== F.end) {
      this.focusOn = null;
      if (V) V.murkCap = null;
      return false;
    }
    const m = F.mid ? boxMiddle(liveBounds(w, F.sel, F.end)) : null;
    if (!m) return false;
    const P = this.box.parent;
    const s = [m[0] - F.mid[0], m[1] - F.mid[1], m[2] - F.mid[2]];
    F.mid = m;
    // (a step of the view's frame: the place's turn and scale, if it has them)
    const v = P ? new THREE.Vector3(...s).transformDirection(P.matrixWorld).multiplyScalar(Math.hypot(...s)) : new THREE.Vector3(...s);
    V.controls.target.add(v);
    V.camera.position.add(v);
    V.controls.update?.();
    return true;
  }
  /**
   * The object's menu's 🌿 Ivy / 🪨 Boulders (FEAT-309, FEAT-326): the coating brush on it here, in Edit world
   * (editor/coatBrush.js: only where brushed, kept with the scene's copy of it, a code-built object too); with
   * { objects: true } a library object opened in 📦 Objects with that coating's brush (its entry's coatings: every copy).
   */
  async coatInObjects(kind, { objects = false } = {}) {
    const node = this.node();
    const id = node?.type === 'imported' ? node.params?.id : null;
    if (!objects || !id || !getEntry(id)) return this.coatBrush.start(kind);
    await this.selectObject(id);
    const st = await this.stage('objects');
    st?.panel?.startCoating?.(kind);
    return true;
  }
  /** Take the selected object out of the one it is in (to after it, in the one that one is in). */
  moveOut() {
    const C = this.ctx, e = this.cur();
    if (!e || e.parent < 0) return;
    const w = C.sim.world;
    const pe = this.entries()[e.parent];
    const rec = w.objectTree?.[this.sel]?.rec;
    this.snapshot();
    e.list.splice(e.at, 1);
    if (rec) this.reframe(e.node, rec, w.origins[this.sel][1], this.parentPose(pe));
    if (!e.list.length && e.list === pe.node.children) delete pe.node.children;
    pe.list.splice(pe.list.indexOf(pe.node) + 1, 0, e.node);
    this.selectNode(e.node);
    this.rebuild();
  }

  key(e) {
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return;
    if (document.querySelector('.ov-back')) return; // (an overlay open over it: the model library, the object editor)
    const C = this.ctx;
    if (C.walk.active) return;
    // Tab: every pane of the module away, Tab again: back (ui/panes.js; not while typing)
    if (this.mode !== 'play' && paneKey(e, moduleOf(this.mode))) return;
    // Ctrl+S save, Ctrl+Shift+S save as, Ctrl+O open (the scene's files: editor/fileMenu.js)
    if (moduleOf(this.mode) === 'scene' && this.mode !== 'camp' && this.files.key(e)) return;
    // the same keys in the Rig, Groups, Objects, Story: their files (editor/libraryFileMenu.js)
    if (kindOfModule(this.mode) && this.libraryFiles.key(kindOfModule(this.mode), e)) return;
    // modes: P play, E edit, Shift+R rig (R alone turns the gizmo, as in 📦 Objects: G moves, R turns) (not while typing; not in the camp's own stage keys; in the
    // Rig as in Edit world, its overlays aside: the animation and clip editors take keys there)
    if (e.code === 'Escape' && !this.menu.hidden) return this.toggleMenu(false);
    if (!e.ctrlKey && !e.metaKey && !e.altKey && this.mode !== 'camp') {
      if (e.code === 'KeyP' && this.mode !== 'play') return this.setMode('play');
      if (e.code === 'KeyE' && this.mode !== 'edit') return this.setMode('edit');
      if (e.code === 'KeyR' && e.shiftKey && this.mode === 'edit') return this.setMode('rig', this.rigTarget());
    }
    // Ctrl+Z undo, Ctrl+Shift+Z / Ctrl+Y redo in every mode but those with a stack of their own
    // (the Rig's clips and sculpt, the Groups, the Objects and the Story: their stages take the keys)
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.code === 'KeyZ' || e.code === 'KeyY') && !STAGE_MODES.includes(this.mode)) {
      e.preventDefault();
      e.code === 'KeyY' || e.shiftKey ? this.doRedo() : this.doUndo();
      return;
    }
    // (Esc: a start armed in the sub navigation not armed, FEAT-380)
    if ((e.code === 'Escape' || e.key === 'Escape') && this.starts?.armed) return this.starts.disarm();
    if (this.mode === 'terrain') return this.terrainMode.key(e); // (its tools, the view, undo)
    if (this.mode !== 'edit') return;
    if (this.lightTool.key(e)) return; // (Esc: the 💡 Light button off)
    if (this.cable.key(e)) return; // (Esc, Enter, Backspace while drawing a cable, FEAT-394)
    if (this.terrain.key(e)) return; // (Esc, Del, Ctrl+D on a terrain's picked area)
    if (this.patrol.key(e)) return; // (Esc, Enter, Del while drawing a patrol, on its picked point)
    if (e.code === 'Escape') {
      if (this.placing) {
        this.placing = null;
        C.view.renderer.domElement.style.cursor = '';
        this.setHint(null);
      } else this.select(-1);
    } else if (e.code === 'Delete' || e.code === 'Backspace') {
      if (this.sel >= 0) (e.preventDefault(), this.remove());
    } else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyD') {
      e.preventDefault();
      // (the selection duplicated; nothing selected: the scene, ⧉ Duplicate…, WP-DUPLICATE)
      if (this.sel >= 0) this.duplicate();
      else this.files?.duplicate?.();
    } else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') {
      e.preventDefault();
      e.shiftKey ? this.doRedo() : this.doUndo();
    } else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyY') {
      e.preventDefault();
      this.doRedo();
    } else if (e.code === 'KeyW' || e.code === 'KeyG') {
      this.gizmoMode = 'translate';
      this.placeGizmo();
      this.refresh();
    } else if (e.code === 'KeyT' || (e.code === 'KeyR' && !e.shiftKey && !e.ctrlKey && !e.metaKey)) {
      this.gizmoMode = 'rotate';
      this.placeGizmo();
      this.refresh();
    }
  }
}
