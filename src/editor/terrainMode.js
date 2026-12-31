/**
 * The Terrain mode (⛰ Terrain in the editor's bar): the world's ground seen from above and shaped
 * there. The scene's terrain is the one edited (several: picked in the panel; none: + New terrain
 * covering the world). The view looks straight down over the whole world (or the place you are
 * in); the wheel zooms, the right button pans, V tilts it to look at it in 3D (the middle button,
 * or Alt + drag, then turns it), F fits it again.
 *
 * Tools (the panel on the left, roomy):
 *   Areas      the terrain's areas (world/gen/terrain/terrain.js) as in Edit world: the list, the presets, the
 *              picked one's fields; in the view their outlines, and on the picked one its handles:
 *              drag its centre (or inside it) to move it, its side handles to size it, the one
 *              beyond its edge to turn it, a polygon's corners (Shift + click on an edge: a new
 *              corner there, Ctrl + click on a corner: away with it).
 *   Brushes    the tools under the Brushes menu: Areas, raise, lower, smooth, flatten, noise the
 *              ground; paint a surface; paint vegetation (trees by kind or a mix, shrubs, flowers,
 *              stones: density and age per stroke); erase what the brushes did: with a radius, a
 *              strength and a falloff ([ and ]: the radius); the Reef, Dunes, Lava stream, Snow
 *              field and Avalanche slope brushes. A stroke is previewed over the ground as you
 *              draw it, and applied when you let go: one undo step, the scene rebuilt once.
 *   Polyline   the tools under the Polyline menu: Road, River, Route and Railway: click their
 *              points, Enter (or a double click) lays it: a strip of its surface, its width,
 *              flattened along it; Esc drops it, Backspace its last point.
 *
 * The top bar's ▦ View menu holds the terrain's view controls: Top, Tilt 3D, Fit and Wind.
 *
 * Over them (PLAN3 CW): 🗺 Map (M), a topographic map over the ground in the top and the tilted view
 * (contour lines at an interval, the ground coloured by height or by what it is, the trees by their
 * kind, a legend: editor/topoMap.js); 🌬 Wind (W), the wind's arrows or streamlines on the map and in
 * the tilted view (PLAN3 DE: editor/windMap.js); ☁ Weather, the scene's wind, rain and snow, temperature,
 * time of day and season set here and seen at once, the simulation run at a chosen speed to watch
 * the trees sway, the rain fall, the snow build and the ground get wet; the Plant brush's forests
 * (needle, broadleaf, jungle) in one click.
 *
 * What the brushes do is the terrain's brush layer (world/gen/terrain/terrainLayer.js), saved with the scene
 * and applied when the terrain builds, after its areas. Ctrl+Z / Ctrl+Y undo and redo here too.
 */
import * as THREE from 'three';
import GUI from 'lil-gui';
import { MODELS, defaultParams, resolveParams } from '../models/index.js';
import { SURFACES, SURFACE_KEYS, terrainField, resolveArea, areaPolygon, toArea, fromArea, areaInside, grassColor } from '../world/gen/terrain/terrain.js';
import { VEG_PARAMS, VEG_KEYS } from '../models/vegetation.js';
import { layerFor, encodeLayer, decodeLayer, layerEmpty, applyStroke, strokeCells, emptyLayer, normalizeRiver, riverArrows, riverSpeed, normalizeRoute, ROUTE_KINDS, ROUTE_DEFAULTS, ROUTE_LIMITS, ROUTE_STATIONS, ROUTE_LIGHTS } from '../world/gen/terrain/terrainLayer.js';
import { MATERIALS, MAT } from '../sim/materials.js';
import { isPlace } from '../models/composite.js';
import { startTakeover, isTakeover, landOwners } from '../world/gen/terrain/groundTakeover.js';
import { regroundTerrain } from '../world/gen/terrain/terrainRebuild.js';
import { PATH_KINDS, PATH_LININGS, PATH_SOURCES, PATH_MOUTHS, PATH_KIND_DEFAULTS, PATH_LIMITS, pathSpeeds, pathFlow, pathProfile } from '../world/gen/terrain/waterPaths.js';
import { PATH_STRUCTURES, BANK_STRUCTURES, hasPathLinks } from '../world/gen/terrain/pathStructures.js';
import { placeStation, stationPanel } from './transitTools.js';
import { cityBakeRows } from './cityBakeTools.js';
import { cityLifeRows } from './cityLifeRows.js';
import { terrainFrame, areaAt } from './terrainPanel.js';
import { norm360 } from './gizmoPose.js';
import { TopoOverlay, topoGrid, contourLines, legendItems, flowLayer } from './topoMap.js';
import { WindOverlay, windSamples, arrowShapes, streamlines, streamShapes, windLegend } from './windMap.js';
import { FORESTS, CROP_FIELDS } from '../models/vegetation.js';
import { DUNE_DEFAULTS, DUNE_SURFACES } from '../world/gen/terrain/dunePaint.js';
import { SWARM_DEFAULTS, SWARM_SPECIES, SWARM_LIMITS, speciesOf, swarmMessage } from '../world/gen/terrain/swarmPaint.js';
import { IVY_DEFAULTS, IVY_KINDS } from '../world/gen/terrain/ivyPaint.js';
import { SEASONS } from '../sim/weather.js';
import { natureAction } from '../sim/nature.js';
import { relaySeaSpawns } from '../sim/seaLife.js';
import { el } from '../ui/dom.js';
import { SeaRouteTool } from './seaRouteTool.js';
import { SurfaceBrush } from './surfaceBrush.js';
import { SURFACE_TOOLS, OBJECT_TOOLS } from '../world/gen/terrain/surfacePaint.js';
import { registerPane, registerViewOptions, viewOptionsChanged } from '../ui/panes.js';
import { cullDynamic, alwaysDrawn } from '../render/culling.js';
import { askConfirm, notify } from '../ui/dialogs.js';
import { ROAD_KINDS, SCALE_MAX, keptTraffic, kindScale } from '../world/transport/routes/flowSpec.js';

const DEG = 180 / Math.PI;
// (a brush layer's place in the scene's JSON, for undo of a stroke alone: TerrainMode.quickRestore)
const MARK = '\u0001layer\u0001';
const MARK_JSON = JSON.stringify(MARK);
const r2 = (v) => +(+v).toFixed(2);


/** The tools: [key, label, tooltip]. */
export const TOOLS = [
  ['areas', '◩ Areas', 'Pick an area, drag its centre, size and turn handles, a polygon’s corners'],
  ['raise', '▲ Raise', 'Raise the ground by the strength (m)'],
  ['lower', '▼ Lower', 'Lower the ground by the strength (m)'],
  ['smooth', '≈ Smooth', 'Smooth the ground (strength 1: fully)'],
  ['flatten', '▬ Flatten', 'Level the ground at the height where the stroke begins (strength 1: fully)'],
  ['noise', '∿ Noise', 'Roughen the ground (± the strength, m)'],
  ['paint', '🖌 Paint', 'Paint a surface: grass, sand, mud, gravel, rock, snow, water…'],
  ['vegetation', '🌲 Plant', 'Paint vegetation: trees (a kind or a mix), shrubs, flowers, mushrooms, grass tufts, dead wood, spider webs, stones (nothing: clears it)'],
  ['erase', '⌫ Erase', 'Undo the brushes where you paint (heights back, paint and planting away)'],
  ['road', '⛙ Road', 'Click the points of a road or path, Enter lays it (Esc: drop it)'],
    ['river', '〰 River', 'Click the points of a water path (a stream, a mill race, a channel, a canal), Enter lays it: its channel, its water and its current; drag a kept one\'s waypoints (Esc: drop it)'],
  ['route', '⛙ Route', 'Click the points of a route (a highway, a rail line, a path, a canal), Enter lays it (Esc: drop it)'],
  ['railway', '🛤 Railway', 'Click the points of a railway line, Enter lays it: a ballast strip for tracks (Esc: drop it)'],
  ['station', '🚏 Station', 'Click beside a drawn route to put a station on it (a railway or metro station, a bus or tram stop, a port, a pier, an airport): it snaps to the route, named, with its platforms and dwell; make lines through the stations with their timetables (editor/transitTools.js)'],
  ['seaRoute', '⛴ Sea route', 'Click the points of a boats\' route over the water (snapped off the shallows for the vessel\'s draught; red: land or too shallow), Enter lays it (Esc: drop it): a voyage sails it by its name'],
  ['reef', '🪸 Reef', 'Paint a reef where there is water (the sea, a lake): the bed lowered to a few metres, outcrops, a crest along the seaward edge, the slope to deep water; coral, sea grass, reef sand and kelp by its zones, and its sea life (on land: nothing, a warning)'],
  ['dune', '🏜 Dunes', 'Paint the Dunes scene’s dunes: rows shaped by the wind, a blow-out, paths, marram grass in tufts, of a material (sand, white sand, black sand, pebbles, desert sand)'],
  ['lava', '🌋 Lava stream', 'Paint a stream of molten lava along a line: a channel dug to the depth, filled with lava, its bed and banks'],
  ['snow', '❄ Snow field', 'A snow-covered area (brush): paints snow on the ground'],
  ['avalanche', '❄ Avalanche slope', 'A snow-covered slope with an avalanche (lawine) potential'],
  ['swarm', '🦋 Swarm', 'Paint a region of insects (butterflies, dragonflies, midges, moths) or small fish schools (only in water): its density and species mix; they come near the eye, posed in the GPU'],
  ['walkstart', '📍 Walk-in start', 'Click a floor (the ground, a floor indoors, a deck, under the cut-away a gallery underground): the walk-through starts there, facing the way the camera looks'],
];
const PREVIEW = { boulders: 0xb0a898, walkstart: 0x4dff7a, swarm: 0xffd84d, reef: 0xff7a8a, dune: 0xe0b060, ivy: 0x3f7d2a, lava: 0xff4020, lavaStream: 0xff4020, snow: 0xffffff, avalanche: 0xffffff, raise: 0xff8a3d, lower: 0x3d8aff, smooth: 0x7dff9a, flatten: 0xffe14d, noise: 0xc58aff, vegetation: 0x2f9e44, erase: 0xff4040, road: 0xd9c9a3, river: 0x4db8ff, route: 0xff9a3d, railway: 0x9a8a6a, seaRoute: 0x4dff7a };

/** The tools grouped under the panel's Brushes and Polyline menus: [key]. */
const POLYLINE = new Set(['road', 'river', 'route', 'railway', 'station', 'seaRoute']);
export const TOOL_GROUPS = [
  ['brushes', 'Brushes', TOOLS.filter(([k]) => !POLYLINE.has(k) && !OBJECT_TOOLS.has(k) && k !== 'walkstart').map(([k]) => k)],
  // (🌿 Ivy and 🪨 Boulders are not here: coatings of an object, painted in 📦 Objects › Materials › Coatings, FEAT-309)
  ['polyline', 'Polyline', TOOLS.filter(([k]) => POLYLINE.has(k)).map(([k]) => k)],
];

/**
 * Where the camera goes to see a box of the world (cx, cz its centre, sx, sz its size, y its
 * ground) whole: straight down (tilt false) or tilted to look at it in 3D; fov in degrees, aspect
 * the view's width over its height. → { position: [x, y, z], target: [x, y, z] }.
 */
export function viewFor({ cx, cz, sx, sz, y = 0 }, fov, aspect, tilt = false) {
  const half = Math.tan(((fov ?? 50) * Math.PI) / 360);
  const d = (1.12 * Math.max(sz, sx / Math.max(0.2, aspect ?? 1))) / (2 * half);
  if (!tilt) return { position: [cx, y + d, cz + d * 1e-3], target: [cx, y, cz] };
  return { position: [cx, y + d * 0.72, cz + d * 0.78], target: [cx, y, cz] };
}

/**
 * The handles of an area (the terrain's frame): its centre, its width and depth (on its sides,
 * not a polygon's), its turn (beyond its near edge), a polygon's corners.
 * → [{ kind: 'centre' | 'width' | 'depth' | 'turn' | 'point', n?, x, z }].
 */
export function areaHandles(a0) {
  const a = resolveArea(a0);
  const out = [{ kind: 'centre', x: a.x, z: a.z }];
  if (a.shape === 'polygon') {
    areaPolygon(a).forEach(([lx, lz], n) => {
      const [x, z] = fromArea(a, lx, lz);
      out.push({ kind: 'point', n, x, z });
    });
    const far = Math.max(...areaPolygon(a).map(([, lz]) => -lz));
    const [x, z] = fromArea(a, 0, -far - 1);
    out.push({ kind: 'turn', x, z });
    return out;
  }
  const [wx, wz] = fromArea(a, a.width / 2, 0);
  const [dx, dz] = fromArea(a, 0, a.depth / 2);
  const [tx, tz] = fromArea(a, 0, -a.depth / 2 - 1);
  out.push({ kind: 'width', x: wx, z: wz }, { kind: 'depth', x: dx, z: dz }, { kind: 'turn', x: tx, z: tz });
  return out;
}

/**
 * An area's fields for a handle dragged to (x, z) (the terrain's frame; grab: where on the
 * centre it was taken, [dx, dz]). → the fields to write.
 */
export function dragArea(a0, h, x, z, grab = [0, 0]) {
  const a = resolveArea(a0);
  if (h.kind === 'centre') return { x: r2(x - grab[0]), z: r2(z - grab[1]) };
  if (h.kind === 'width') return { width: r2(Math.max(0.2, 2 * Math.abs(toArea(a, x, z)[0]))) };
  if (h.kind === 'depth') return { depth: r2(Math.max(0.2, 2 * Math.abs(toArea(a, x, z)[1]))) };
  if (h.kind === 'turn') {
    // (the handle sits at the area's local (0, −L): its offset in the terrain is (−sin r, −cos r) L)
    const dx = x - a.x, dz = z - a.z;
    if (Math.hypot(dx, dz) < 1e-6) return {};
    return { rotation: Math.round(norm360(Math.atan2(-dx, -dz) * DEG)) };
  }
  if (h.kind === 'point') {
    const P = areaPolygon(a).map((q) => q.slice());
    const [lx, lz] = toArea(a, x, z);
    P[h.n] = [r2(lx), r2(lz)];
    return { points: P };
  }
  return {};
}

/** A polygon's corners with a new one on the edge nearest (lx, lz) (its own frame). */
export function insertPolygonPoint(P, lx, lz) {
  let best = 0, bd = Infinity;
  for (let i = 0; i < P.length; i++) {
    const [ax, az] = P[i], [bx, bz] = P[(i + 1) % P.length];
    const ex = bx - ax, ez = bz - az;
    const t = Math.max(0, Math.min(1, ((lx - ax) * ex + (lz - az) * ez) / (ex * ex + ez * ez || 1e-9)));
    const d = Math.hypot(lx - ax - ex * t, lz - az - ez * t);
    if (d < bd) (bd = d), (best = i);
  }
  const out = P.map((q) => q.slice());
  out.splice(best + 1, 0, [r2(lx), r2(lz)]);
  return out;
}

/** A sampler of a height field's ground (m, the terrain's frame), between its cells. */
export function groundSampler(F) {
  return (x, z) => {
    const fx = Math.max(0, Math.min(F.nx - 1, x / F.h + F.hx));
    const fz = Math.max(0, Math.min(F.nz - 1, z / F.h + F.hz));
    const i = Math.min(F.nx - 2, Math.floor(fx)), k = Math.min(F.nz - 2, Math.floor(fz));
    if (i < 0 || k < 0) return F.ground[0];
    const tx = fx - i, tz = fz - k;
    const g = (a, b) => F.ground[a + F.nx * b];
    const top = g(i, k) + (g(i + 1, k) - g(i, k)) * tx;
    const bot = g(i, k + 1) + (g(i + 1, k + 1) - g(i, k + 1)) * tx;
    return top + (bot - top) * tz;
  };
}

/**
 * The level of the water over the ground of a terrain's field (F) at a point of its frame (m;
 * -Infinity: none): its water's (a lake, a painted pond), else the terrain's sea (params p: at its
 * base water level). The Reef brush paints only where there is some (PLAN3 HG).
 */
export function waterSampler(F, p) {
  const sea = p?.sea ? (p.base ?? 1) + (p.level ?? -0.2) : -Infinity;
  return (x, z) => {
    const i = Math.max(0, Math.min(F.nx - 1, Math.round(x / F.h) + F.hx));
    const k = Math.max(0, Math.min(F.nz - 1, Math.round(z / F.h) + F.hz));
    const f = F.fluid[i + F.nx * k];
    return Number.isFinite(f) ? f : sea;
  };
}

/** What a Reef stroke did, said (its cells: applyStroke's; .refused 'land' when it was all on land). */
export function reefMessage(done) {
  if (done?.refused === 'land') return '⚠ A reef goes only under water: there is land here, nothing was painted (paint it where the sea or a lake is).';
  const n = done?.size ?? 0;
  return `Reef painted over ${n} cells under water${done?.land ? ` (${done.land} on land left as they were)` : ''}: its sea life comes with it.`;
}

/** The colour a surface is previewed in. */
function surfaceColor(k) {
  const S = SURFACES[k];
  if (!S) return [0.8, 0.8, 0.8];
  if (S.fluid === 'water') return [0.2, 0.45, 0.85];
  if (S.fluid) return [0.95, 0.35, 0.1];
  if (S.snow) return [0.95, 0.96, 1];
  if (S.grass) return grassColor(0.35);
  return S.color ?? MATERIALS[MAT[S.top]]?.color ?? [0.7, 0.7, 0.7];
}

export class TerrainMode {
  constructor(ed) {
    this.ed = ed;
    this.tool = 'raise';
    this.brush = { radius: 3, strength: 0.6, falloff: 0.6, surface: 'sand', fixed: false, height: 1 };
    this.reef = { depth: 2.5, crest: 1.2, life: 1, strength: 1 }; // (the Reef brush's own, PLAN3 HG: its radius and falloff the brush's; strength 0..1: how far the bed goes to the reef's shape in a stroke, FEAT-207)
    this.dune = { ...DUNE_DEFAULTS }; // (the Dunes brush's own: its radius and falloff the brush's)
    // (the Swarm brush's own, PLAN3 HM d: a region's kind, density, species mix and reach; world/gen/terrain/swarmPaint.js)
    this.swarm = { kind: 'insects', density: SWARM_DEFAULTS.insects.density, near: SWARM_DEFAULTS.insects.near, mix: { ...SWARM_DEFAULTS.insects.mix }, pick: 0 };
    this.ivy = { ...IVY_DEFAULTS }; // (the Ivy brush's own: its kind, leaf density, climbable cliffs; radius and falloff the brush's)
    this.lava = { width: 4, depth: 0.8, flow: 8 };
    this.veg = { ...Object.fromEntries(VEG_KEYS.filter((k) => k !== 'vegSeed').map((k) => [k, VEG_PARAMS[k].value])), trees: 'mix: temperate', treeDensity: 4 };
    this.road = { width: 3, shoulder: 1.5, surface: 'gravel' };
    // (a water path, FEAT-235 W1: world/gen/terrain/waterPaths.js; level null: the layer's painted water level)
    this.river = { kind: 'stream', width: 4, depth: 0.8, flow: 8, bank: 'mud', bankHeight: 0.2, lining: 'earth', ownLevel: false, level: 0, fall: 0, source: 'spring', sourceArea: '', mouth: 'none', mouthArea: '', name: '', pick: 0, wp: 0 };
    this.route = { kind: 'road', width: 12, shoulder: 2, surface: 'paving', depth: 1.2, name: '', pick: 0, lanes: 4, height: 0, station: 'none', roundabout: false, crossing: false, trafficLights: false, streetlight: 'none', waypoints: false, showcase: '', altitude: 900 };
    this.tilt = false;
    this.k = -1; // the terrain edited (its number in the world, as the editor numbers objects)
    this.stroke = null;
    this.drag = null;
    this.roadPts = [];
    this.lavaPts = [];
    const v = ed.ctx.view;
    this.cv = v.renderer.domElement;
    // the view's overlay: the brush's ring, the stroke's preview, the road, the picked area's handles
    this.group = new THREE.Group();
    this.group.visible = false;
    v.root.add(this.group);
    const line = (color) => {
      const l = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true }));
      l.renderOrder = 8;
      cullDynamic(l);
      this.group.add(l);
      return l;
    };
    this.ring = line(0xffffff);
    this.roadLine = line(0xffd27a);
    this.riverLine = line(0x4db8ff);
    this.routeLine = line(0xff9a3d);
    // (the ⛴ Sea route tool: its line, checked as it is drawn, and the routes kept; editor/seaRouteTool.js)
    this.sea = new SeaRouteTool(this, { groundSampler, waterSampler });
    // (the brushes on whatever surface the cursor is on, the cut-away and the 📍 walk-in start: editor/surfaceBrush.js, FEAT-263/264)
    this.surf = new SurfaceBrush(this);
    this.flowSegs = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, opacity: 0.95 }));
    this.flowSegs.renderOrder = 8;
    cullDynamic(this.flowSegs, { pad: 1 });
    this.group.add(this.flowSegs);
    this.preview = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ size: 0.4, vertexColors: true, transparent: true, opacity: 0.75, depthTest: false }));
    this.preview.renderOrder = 7;
    cullDynamic(this.preview, { pad: 0.5 });
    this.group.add(this.preview);
    this.handles = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ size: 11, sizeAttenuation: false, vertexColors: true, depthTest: false }));
    this.handles.renderOrder = 9;
    alwaysDrawn(this.handles, "the editor's handles, sized in pixels; only while the Terrain editor is open");
    this.group.add(this.handles);
    this.handleList = [];
    // the topographic map (editor/topoMap.js) and its legend; the weather's preview run
    this.topo = { on: false, mode: 'height', interval: 1, trees: true, flood: 0.5 };
    this.topoOverlay = new TopoOverlay(v.root);
    this.legend = el('div', { id: 'topoLegend', hidden: true });
    document.body.append(this.legend);
    this.run = { on: false, speed: 20, snowSpeed: 60 };
    // the wind on the map and in the view (editor/windMap.js, PLAN3 DE)
    this.wind = { on: false, mode: 'arrows', above: 2, spacing: 4 };
    this.windOverlay = new WindOverlay(v.root);
    this.windLegendEl = el('div', { id: 'windLegend', hidden: true });
    document.body.append(this.windLegendEl);
    // the panel
    this.panel = el('div', { id: 'terrainMode', hidden: true });
    document.body.append(this.panel);
    // (folds to a tab at its edge: ui/panes.js)
    registerPane(this.panel, { module: 'scene', id: 'terrain', label: 'Terrain', side: 'left' });
    // the terrain's view controls in the top bar's View menu (Top, Tilt 3D, Fit, Wind)
    registerViewOptions('scene', () => this.viewOptions());
    // the pointer: before the orbit controls and the Play tools (a left press here is a stroke)
    window.addEventListener('pointerdown', (e) => this.down(e), true);
    window.addEventListener('pointermove', (e) => this.move(e), true);
    window.addEventListener('pointerup', (e) => this.up(e), true);
    this.cv.addEventListener('dblclick', (e) => {
      if (this.on() && POLYLINE.has(this.tool)) this.layPolyline();
      void e;
    });
  }

  on() {
    return this.ed.mode === 'terrain';
  }

  /** The Terrain view items of the View menu (only while the Terrain mode is on). */
  viewOptions() {
    if (!this.on()) return [];
    return [
      {
        title: 'Terrain view',
        items: [
          { key: 'top', label: '⊤ Top', hint: 'V', on: !this.tilt, select: () => this.tilt && this.toggleTilt() },
          { key: 'tilt', label: '◿ Tilt 3D', hint: 'V', on: this.tilt, select: () => !this.tilt && this.toggleTilt() },
          { key: 'fit', label: '⤢ Fit', hint: 'F', on: false, select: () => this.fit() },
          { key: 'wind', label: '🌬 Wind', hint: 'W', on: this.wind.on, select: () => ((this.wind.on = !this.wind.on), this.refresh()) },
        ],
      },
    ];
  }

  /* ---------------- entering and leaving ---------------- */
  enter() {
    const c = this.ed.ctx.view.controls;
    this.saved = { buttons: { ...c.mouseButtons }, minPolar: c.minPolarAngle, maxPolar: c.maxPolarAngle, ssp: c.screenSpacePanning, cam: this.ed.ctx.view.camera.position.clone(), target: c.target.clone() };
    c.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.PAN };
    c.screenSpacePanning = false;
    this.panel.hidden = false;
    this.group.visible = true;
    this.ensure();
    this.fit();
    this.surf.enter();
    this.refresh();
    // the patrols and routes drawn in the world, on the ground being edited (editor/patrolPanel.js)
    this.ed.patrol?.draw?.();
    viewOptionsChanged('scene');
  }
  leave() {
    const c = this.ed.ctx.view.controls;
    if (this.saved) {
      c.mouseButtons = this.saved.buttons;
      c.minPolarAngle = this.saved.minPolar;
      c.maxPolarAngle = this.saved.maxPolar;
      c.screenSpacePanning = this.saved.ssp;
      c.update();
    }
    this.stroke = this.drag = null;
    this.surf.leave();
    this.roadPts = [];
    this.lavaPts = [];
    this.riverPts = [];
    this.routePts = [];
    this.panel.hidden = true;
    this.group.visible = false;
    this.topoOverlay.show(false);
    this.legend.hidden = true;
    this.showWind(false);
    if (this.run.on) this.runWeather(false);
    this.gui?.destroy();
    this.gui = null;
    viewOptionsChanged('scene');
  }

  /* ---------------- the terrain edited ---------------- */
  /** The scene's terrains: [{ k, node }] (k: its number in the world). */
  terrains() {
    return this.ed
      .entries()
      .map((e, k) => ({ k, node: e.node, depth: e.depth }))
      .filter((e) => e.node?.type === 'terrain');
  }
  /** Make the edited terrain the editor's selection (the first one, if none of them is). */
  ensure() {
    const ed = this.ed;
    const T = this.terrains();
    if (!T.length) return (this.k = -1);
    const keep = T.find((t) => t.k === ed.sel) ?? T.find((t) => t.k === this.k) ?? T[0];
    if (ed.sel !== keep.k) {
      ed.terrain.selectObject(keep.k, ed.sel);
      ed.sel = keep.k;
    }
    this.k = keep.k;
    ed.terrain.areas(keep.node);
    return this.k;
  }
  /** The edited terrain: { ob, frame, areas, p (its params resolved) }, or null. */
  cur() {
    if (this.k < 0) return null;
    const T = this.ed.terrain.terrain();
    if (!T) return null;
    return { ...T, p: resolveParams(MODELS.terrain, T.ob.params) };
  }
  /**
   * Is the scene's ground built in code (objects lay its natural ground), with no terrain to edit?
   * A new flat terrain would be laid under that ground, and the brushes on it would not show.
   */
  codeGround() {
    const w = this.ed.ctx.sim?.world;
    if (!w) return false;
    for (const o of landOwners(w)) if (o >= 0) return true;
    return false;
  }
  /** + New terrain: flat, covering the world (first in the scene; what stood on the ground stands on it). */
  newTerrain() {
    const ed = this.ed;
    const C = ed.ctx;
    if (this.codeGround()) return void notify('This scene’s ground is built in code: take it over to shape the real landscape as a terrain.', { key: 'terrain-takeover', ms: 5000 });
    const [sx, , sz] = C.scene.world.size;
    let o = { type: 'terrain', params: defaultParams('terrain'), x: sx / 2, z: sz / 2, rotation: 0, ignite: false };
    o = MODELS.terrain.create(o);
    Object.assign(o.params, { width: sx, depth: sz, areas: [] });
    ed.snapshot();
    for (const q of C.scene.objects) if (!isPlace(q) && q.y === undefined) q.y = 'auto';
    C.scene.objects.unshift(o);
    ed.selectNode(o);
    this.k = ed.sel;
    ed.rebuild();
    this.fit();
  }

  /**
   * Take over this ground: the scene's voxel ground (laid by its generators) sampled into a terrain
   * with a height map (world/gen/terrain/groundTakeover.js), a few rows of columns a frame with a progress
   * line, then put in the scene (last: the other objects keep their numbers, and so their seeds)
   * and the scene rebuilt from it, the generator's ground stripped (models/voxelizer.js). One undo step.
   */
  takeOver() {
    if (this.taking) return Promise.resolve(null);
    const ed = this.ed;
    const C = ed.ctx;
    // (sampled from the world as built: one that has run since, burnt or dug, is built afresh first)
    if (C.sim?.world?.time > 0) C.restart();
    const w = C.sim?.world;
    if (!w) return Promise.resolve(null);
    const T = startTakeover(w, { name: C.scene.name ?? '' });
    const t0 = performance.now();
    this.taking = { line: 'Taking over the ground: 0 %' };
    this.refresh();
    const show = (t) => {
      this.taking.line = t;
      if (this.progressEl) this.progressEl.textContent = t;
    };
    return new Promise((resolve) => {
      const tick = () => {
        // (about 8 ms of it a frame)
        const f0 = performance.now();
        let r;
        do r = T.step(8);
        while (!r.done && performance.now() - f0 < 8);
        show(`Taking over the ground: ${Math.round(r.progress * 100)} % (${w.nx} × ${w.nz} columns)`);
        if (!r.done) return void requestAnimationFrame(tick);
        const { object, stats } = T.result();
        this.taking = null;
        ed.snapshot();
        C.scene.objects.push(object);
        ed.selectNode(object);
        this.k = ed.sel;
        const kb = (b) => (b / 1024).toFixed(0);
        this.tookOver = `Took over ${stats.columns} of ${stats.of} columns (${stats.palette} kinds of ground) in ${((performance.now() - t0) / 1000).toFixed(1)} s · height map ${kb(stats.text)} KB saved, ${kb(stats.working)} KB in memory.`;
        ed.rebuild();
        this.fit();
        this.refresh();
        resolve(stats);
      };
      requestAnimationFrame(tick);
    });
  }

  /* ---------------- the camera ---------------- */
  /** The camera over the terrain (or the world), straight down or tilted. */
  fit() {
    const v = this.ed.ctx.view;
    const w = this.ed.ctx.sim?.world;
    if (!w) return;
    const T = this.cur();
    let box = { cx: w.size[0] / 2, cz: w.size[2] / 2, sx: w.size[0], sz: w.size[2], y: w.h };
    if (T) {
      const [cx, cy, cz] = T.frame.toWorld(0, 0, 0);
      box = { cx, cz, sx: Math.min(T.p.width, w.size[0] * 2), sz: Math.min(T.p.depth, w.size[2] * 2), y: cy + (T.p.base ?? 1) };
    }
    const r = this.cv.getBoundingClientRect();
    const { position, target } = viewFor(box, v.camera.fov, r.width / Math.max(1, r.height), this.tilt);
    const c = v.controls;
    c.target.copy(v.root.localToWorld(new THREE.Vector3(...target)));
    v.camera.position.copy(v.root.localToWorld(new THREE.Vector3(...position)));
    this.setTilt(this.tilt);
  }
  /** Straight down (the controls only spin it), or free to look at it in 3D. */
  setTilt(t) {
    const c = this.ed.ctx.view.controls;
    this.tilt = t;
    c.minPolarAngle = 0;
    c.maxPolarAngle = t ? Math.PI * 0.48 : 0;
    c.update();
    this.topoOverlay.setTop(!t);
    this.windOverlay.setTop(!t);
    if (this.wind.on) this.drawWind();
    viewOptionsChanged('scene');
  }
  toggleTilt() {
    const v = this.ed.ctx.view;
    const c = v.controls;
    const d = v.camera.position.distanceTo(c.target);
    const t = !this.tilt;
    // (about the same spot: tilted back to ~45°, or up over it)
    const off = t ? new THREE.Vector3(0, d * 0.68, d * 0.73) : new THREE.Vector3(0, d, d * 1e-3);
    v.camera.position.copy(c.target).add(off);
    this.setTilt(t);
  }

  /* ---------------- the ground under the pointer ---------------- */
  /** The ray under the pointer in the world's own coordinates. */
  ray(e) {
    const v = this.ed.ctx.view;
    const r = this.cv.getBoundingClientRect();
    const rc = (this._rc ??= new THREE.Raycaster());
    rc.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), v.camera);
    const o = v.root.worldToLocal(rc.ray.origin.clone());
    const d = v.root.worldToLocal(rc.ray.origin.clone().add(rc.ray.direction)).sub(o).normalize();
    return { o, d };
  }
  /**
   * Where the pointer meets the ground: marched over the world's columns (their tops), else the
   * terrain's base plane. → [x, y, z] in the world, or null.
   */
  groundHit(e) {
    const w = this.ed.ctx.sim?.world;
    if (!w) return null;
    const { o, d } = this.ray(e);
    const [sx, sy, sz] = w.size;
    const h = w.h;
    // (the ray's span inside the world's box)
    let t0 = 0, t1 = 1e5;
    for (const [oa, da, lo, hi] of [[o.x, d.x, 0, sx], [o.y, d.y, 0, sy + 50], [o.z, d.z, 0, sz]]) {
      if (Math.abs(da) < 1e-9) {
        if (oa < lo || oa > hi) return this.planeHit(o, d);
        continue;
      }
      let a = (lo - oa) / da, b = (hi - oa) / da;
      if (a > b) [a, b] = [b, a];
      t0 = Math.max(t0, a);
      t1 = Math.min(t1, b);
    }
    if (t1 > t0) {
      const step = h * 0.5;
      for (let t = t0; t <= t1; t += step) {
        const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
        const cx = Math.floor(x / h), cz = Math.floor(z / h);
        if (cx < 0 || cz < 0 || cx >= w.nx || cz >= w.nz) continue;
        const top = (w.colTop[cx + w.nx * cz] + 1) * h;
        if (y <= top) return [x, top, z];
      }
    }
    return this.planeHit(o, d);
  }
  planeHit(o, d) {
    const T = this.cur();
    const y = T ? T.frame.toWorld(0, T.p.base ?? 1, 0)[1] : 0;
    if (Math.abs(d.y) < 1e-6) return null;
    const t = (y - o.y) / d.y;
    return t > 0 ? [o.x + d.x * t, y, o.z + d.z * t] : null;
  }
  /** The ground under the pointer in the terrain's frame ([x, z]), or null. */
  terrainPoint(e, T = this.cur()) {
    const p = T && this.groundHit(e);
    if (!p) return null;
    const [x, , z] = T.frame.toLocal(...p);
    return [x, z];
  }
  /** The top of the world's ground at a terrain point (world y, a little above it). */
  drape(T, x, z, up = 0.08) {
    const w = this.ed.ctx.sim.world;
    const p = T.frame.toWorld(x, 0, z);
    const cx = Math.floor(p[0] / w.h), cz = Math.floor(p[2] / w.h);
    const top = cx >= 0 && cz >= 0 && cx < w.nx && cz < w.nz ? w.colTop[cx + w.nx * cz] : -1;
    return [p[0], (top + 1) * w.h + up, p[2]];
  }
  /** A world point on screen ([x, y, depth]). */
  screen(p) {
    const v = this.ed.ctx.view;
    const q = v.root.localToWorld(new THREE.Vector3(...p)).project(v.camera);
    const r = this.cv.getBoundingClientRect();
    return [r.left + ((q.x + 1) / 2) * r.width, r.top + ((1 - q.y) / 2) * r.height, q.z];
  }

  /* ---------------- the pointer ---------------- */
  down(e) {
    if (!this.on() || e.target !== this.cv || e.button !== 0 || e.altKey) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    // (a brush off the terrain's open ground, an object brush, the walk-in start: on the surface under the pointer)
    if (this.surf.down(e)) return;
    const T = this.cur();
    if (!T) return;
    const q = this.terrainPoint(e, T);
    if (this.tool === 'areas') return this.areaDown(e, T, q);
    if (this.tool === 'river' && !this.riverPts?.length && this.waypointDown(e, T)) return;
    if (!q) return;
    // (a station put on the nearest drawn route: editor/transitTools.js, FEAT-238 RT1)
    if (this.tool === 'station') return void placeStation(this, q);
    if (this.tool === 'seaRoute') return void this.sea.down(T, q);
    if (this.tool === 'road' || this.tool === 'river' || this.tool === 'route' || this.tool === 'railway' || this.tool === 'lava' || this.tool === 'lavaStream' || this.tool === 'lavaRiver') {
      const pts = this.tool === 'road' ? this.roadPts : this.tool === 'river' ? (this.riverPts ??= []) : this.tool === 'route' || this.tool === 'railway' ? (this.routePts ??= []) : (this.lavaPts ??= []);
      pts.push([r2(q[0]), r2(q[1])]);
      this.drawRoad(T);
      const what = this.tool === 'road' ? 'Road' : this.tool === 'river' ? 'River' : this.tool === 'route' ? 'Route' : this.tool === 'railway' ? 'Railway' : 'Lava stream';
      this.hint(`${what}: ${pts.length} point${pts.length > 1 ? 's' : ''} · Enter or double click lays it · Backspace: the last one away · Esc: drop it`);
      return;
    }
    // a stroke: on a working copy of the layer, previewed until you let go
    const D = layerFor(T.p);
    this.stroke = { T, D, points: [q], cells: new Map(), pending: true };
    this.cv.setPointerCapture?.(e.pointerId);
    this.extendStroke([q]);
  }
  move(e) {
    if (!this.on()) return;
    if (this.drag) return void this.drag.move(e);
    if (this.surf.move(e)) return;
    const T = this.cur();
    if (!T) return;
    const q = e.target === this.cv || this.stroke ? this.terrainPoint(e, T) : null;
    this.cursor = q;
    this.drawRing(T);
    if (this.stroke && q) {
      const last = this.stroke.points[this.stroke.points.length - 1];
      if (Math.hypot(q[0] - last[0], q[1] - last[1]) >= Math.max(0.1, this.brush.radius / 8)) {
        this.stroke.points.push(q);
        this.extendStroke([last, q]);
      }
    }
  }
  up(e) {
    if (!this.on() || e.button !== 0) return;
    if (this.drag) {
      e.stopImmediatePropagation();
      return void this.drag.up(e);
    }
    if (this.surf.up(e)) return void e.stopImmediatePropagation();
    if (!this.stroke) {
      if (e.target === this.cv && !e.altKey) e.stopImmediatePropagation(); // (no Play tool's click here)
      return;
    }
    e.stopImmediatePropagation();
    const S = this.stroke;
    this.stroke = null;
    this.clearPreview();
    this.commitStroke(S);
  }

  /** More of the stroke: its new cells shown over the ground. */
  extendStroke(pts) {
    const S = this.stroke;
    const b = this.brush;
    strokeCells(S.D, pts, b.radius, b.falloff, S.cells);
    this.drawPreview(S.T, S.D, S.cells);
  }
  /** The stroke into the terrain's layer: one undo step, the scene rebuilt. */
  commitStroke(S) {
    const ed = this.ed;
    const T = this.cur();
    if (!T) return;
    const h = ed.ctx.sim.world.h;
    const F = terrainField(T.p, h);
    const ground = groundSampler(F);
    const b = this.brush;
    const stroke = { tool: this.tool, points: S.points, radius: b.radius, strength: b.strength, falloff: b.falloff, surface: b.surface, veg: { ...this.veg }, seed: (S.D.vegs.length + S.points.length) % 997 + 1 };
    if (this.tool === 'flatten' && b.fixed) stroke.target = (T.p.base ?? 1) + b.height;
    if (this.tool === 'reef') Object.assign(stroke, this.reef);
    if (this.tool === 'dune') Object.assign(stroke, this.dune);
    if (this.tool === 'swarm') Object.assign(stroke, { kind: this.swarm.kind, density: this.swarm.density, near: this.swarm.near, mix: { ...this.swarm.mix } });
    if (this.tool === 'ivy') Object.assign(stroke, this.ivy);
    const D = layerFor(T.p);
    const done = applyStroke(D, stroke, ground, waterSampler(F, T.p));
    if (this.tool === 'dune') this.hint(`Dunes painted over ${done?.size ?? 0} cells (${this.dune.rows} rows, ${DUNE_SURFACES[this.dune.surface] ?? this.dune.surface}).`);
    if (this.tool === 'ivy') this.hint(`Ivy (${this.ivy.kind}) painted over ${done?.size ?? 0} cells${this.ivy.climb ? '; a steep cliff there gets a climbable face' : ''}.`);
    // (a reef on land: nothing done, and said: PLAN3 HG)
    if (this.tool === 'reef') {
      const msg = reefMessage(done);
      this.hint(msg);
      if (done.refused) return void notify(msg, { key: 'reef-land', ms: 5000 });
    }
    // (fish on land: nothing done, and said, as a reef's; PLAN3 HM d)
    if (this.tool === 'swarm') {
      const msg = swarmMessage(done, this.swarm.kind);
      this.hint(msg);
      if (done.refused) return void notify(msg, { key: 'swarm-land', ms: 5000 });
    }
    ed.snapshot();
    const old = { ...T.ob.params };
    T.ob.params.layer = layerEmpty(D) ? null : encodeLayer(D);
    // (painted vegetation puts objects down, ivy grows vines and climb faces: the scene built again whole)
    if (this.tool === 'vegetation' || this.tool === 'ivy' || !this.reground(old)) ed.rebuild();
  }
  /**
   * A taken-over ground laid again only in the columns its params' change touched
   * (world/gen/terrain/terrainRebuild.js), not the whole scene rebuilt (that took 50–85 s on the city and the
   * forest). old: its params before. → done (false: rebuild the scene).
   */
  reground(old) {
    const ed = this.ed;
    const C = ed.ctx;
    const w = C.sim?.world;
    const ob = ed.node();
    if (!w || !ob || !isTakeover(ob) || !isTakeover({ type: 'terrain', params: old })) return false;
    // (structures on its water paths: the scene built again, so that they follow the paths: FEAT-235 W2)
    if (hasPathLinks(C.scene?.objects)) return false;
    const rec0 = w.objectTree?.[ed.sel]?.rec;
    if (!rec0) return false;
    const rec = rec0 === ob ? ob : { ...rec0, params: ob.params };
    const seen = w.geomVersion;
    const r = regroundTerrain(w, rec, ed.sel, old, { nOwn: ed.entries().length });
    if (!r.ok) return false;
    // (the smooth surface meshes the chunks round the box again, not the whole world hashed for it)
    if (r.box) C.view?.surface?.markColumns?.(r.box, seen);
    // (its reefs' life and their beds' dressing taken again: the areas the ground's new layout gave, FEAT-207)
    if (relaySeaSpawns(w, ed.sel) || this.tool === 'reef') C.view?.undersea?.setWorld?.(w);
    // (its water paths' running water, laid again with the ground: drawn again, FEAT-235 W1)
    if (this.tool === 'river') C.view?.waterworks?.setWorld?.(w);
    // (the trees on it put down on the ground as it is now, models/treeFoot.js: drawn again where they stand, FEAT-217)
    if (r.trees?.some((t) => t.dy || t.removed)) C.view?.trees?.setWorld?.(w);
    this.lastReground = r;
    if (r.box) this.hint(`Ground laid again in ${r.box[2] - r.box[0] + 1} × ${r.box[3] - r.box[1] + 1} columns (${r.changed} voxels) in ${r.ms.toFixed(0)} ms.`);
    ed.select(ed.sel);
    return true;
  }
  /**
   * Undo or redo to a scene that differs from this one only in the picked taken-over terrain's
   * brush layer: that layer back, the ground laid again where it changed (reground). json: the
   * scene to go to (as undo keeps it). → done (false: the editor loads it whole).
   */
  quickRestore(json) {
    const ed = this.ed;
    const ob = ed.node();
    if (!ob || !isTakeover(ob)) return false;
    // (this scene as undo keeps it, the layer a marker: what is round the marker must be the same)
    const keep = ob.params.layer;
    ob.params.layer = MARK;
    const S = ed.state();
    ob.params.layer = keep;
    // (the marker may be there more than once: a scene of places keeps the place's objects twice, as
    // its objects and in its zone, editor.js sceneJson; with the first alone the rest never matched, and
    // every undo on the Port city's ground loaded the scene whole: a second, the look reset, grey cubes)
    const parts = S.split(MARK_JSON);
    const k = parts.length - 1;
    if (k < 1) return false;
    const fixed = parts.reduce((a, p) => a + p.length, 0);
    const len = (json.length - fixed) / k;
    if (!(len >= 0) || len !== Math.floor(len) || !json.startsWith(parts[0])) return false;
    const text = json.slice(parts[0].length, parts[0].length + len);
    if (parts.join(text) !== json) return false;
    let layer;
    try {
      layer = JSON.parse(text);
    } catch {
      return false;
    }
    const old = { ...ob.params };
    ob.params.layer = layer;
    if (this.reground(old)) return true;
    ob.params.layer = keep;
    return false;
  }
  /** Enter or double click: lay the road or the river being drawn. */
  layPolyline() {
    if (this.tool === 'river') return void this.layRiver();
    if (this.tool === 'route' || this.tool === 'railway') return void this.layRoute();
    if (this.tool === 'seaRoute') return void this.sea.lay();
    if (this.tool === 'lava' || this.tool === 'lavaStream' || this.tool === 'lavaRiver') return void this.layLava();
    return void this.layRoad();
  }
  /** The road drawn: laid into the layer (one undo step). */
  layRoad() {
    const T = this.cur();
    const P = this.roadPts;
    this.roadPts = [];
    this.lavaPts = [];
    if (!T || P.length < 2) return this.drawRoad(T);
    const ed = this.ed;
    const ground = groundSampler(terrainField(T.p, ed.ctx.sim.world.h));
    const D = layerFor(T.p);
    applyStroke(D, { tool: 'road', points: P, width: this.road.width, shoulder: this.road.shoulder, surface: this.road.surface }, ground);
    ed.snapshot();
    const old = { ...T.ob.params };
    T.ob.params.layer = encodeLayer(D);
    if (!this.reground(old)) ed.rebuild();
    this.hint(`Road laid: ${P.length} points, ${this.road.width} m of ${this.road.surface}.`);
  }
  /** The river drawn: a water channel carved and painted into the layer (one undo step). */
  layRiver() {
    const T = this.cur();
    const P = this.riverPts ?? [];
    this.riverPts = [];
    if (!T || P.length < 2) return this.drawRoad(T);
    const ed = this.ed;
    const ground = groundSampler(terrainField(T.p, ed.ctx.sim.world.h));
    const D = layerFor(T.p);
    const R = this.river;
    const path = { kind: R.kind, width: R.width, depth: R.depth, flow: R.flow, bank: R.bank, bankHeight: R.bankHeight, lining: R.lining, level: R.ownLevel ? R.level : null, fall: R.fall, source: R.source, sourceArea: R.sourceArea, mouth: R.mouth, mouthArea: R.mouthArea };
    applyStroke(D, { tool: 'river', points: P, ...path, base: T.p.base ?? 1, name: R.name || undefined }, ground);
    ed.snapshot();
    const old = { ...T.ob.params };
    T.ob.params.layer = encodeLayer(D);
    if (!this.reground(old)) ed.rebuild();
    this.river.pick = Math.max(0, D.rivers.length - 1);
    this.hint(`${R.kind[0].toUpperCase() + R.kind.slice(1)} laid: ${P.length} points, ${R.width} m wide, depth ${R.depth} m, ${R.lining}, flow ${(pathFlow(path) * 1000).toFixed(0)} l/s (${riverSpeed(path).toFixed(2)} m/s).`);
    this.refresh();
  }
  /**
   * A kept water path laid again (its channel dug and its banks shaped to its fields now, FEAT-235 W1; the old channel
   * filled first where the new one does not run, W4):
   * next its new fields (normalizeRiver), k its place in the list. One undo step.
   */
  relayRiver(k, next) {
    const T = this.cur();
    if (!T) return;
    const ed = this.ed;
    const ground = groundSampler(terrainField(T.p, ed.ctx.sim.world.h));
    const D = layerFor(T.p);
    // (its old channel filled where the new one does not run: FEAT-235 W4)
    const was = D.rivers[k];
    D.rivers[k] = next;
    applyStroke(D, { ...next, tool: 'river', base: T.p.base ?? 1, ...(was ? { was } : {}) }, ground);
    ed.snapshot();
    const old = { ...T.ob.params };
    T.ob.params.layer = encodeLayer(D);
    if (!this.reground(old)) ed.rebuild();
    this.refresh();
  }
  /** One waypoint's own value of the picked path (null: the path's), its channel laid again. */
  setWaypointProp(i, key, val) {
    const T = this.cur();
    if (!T) return;
    const k = +this.river.pick;
    const r = layerFor(T.p).rivers?.[k];
    if (!r || i < 0 || i >= r.points.length) return;
    const wp = Array.from({ length: r.points.length }, (_, j) => ({ ...(r.wp?.[j] ?? {}) }));
    if (val === null || val === undefined) delete wp[i][key];
    else wp[i][key] = val;
    this.relayRiver(k, normalizeRiver({ ...r, wp }, k));
  }
  /** Change a kept river's properties (arrows and speed follow at once; Relight? no: layout again to reshape). */
  setRiverProp(key, val) {
    const T = this.cur();
    if (!T) return;
    const D = layerFor(T.p);
    const r = D.rivers?.[+this.river.pick];
    if (!r) return;
    const next = normalizeRiver({ ...r, [key]: val }, +this.river.pick);
    // (its shape: the channel laid again; FEAT-235 W1)
    if (['kind', 'width', 'depth', 'bankHeight', 'lining', 'level', 'fall'].includes(key)) return this.relayRiver(+this.river.pick, next);
    if (['name', 'flow', 'bank', 'source', 'sourceArea', 'mouth', 'mouthArea'].includes(key)) {
      D.rivers[+this.river.pick] = next;
      const ed = this.ed;
      ed.snapshot();
      const old = { ...T.ob.params };
      T.ob.params.layer = encodeLayer(D);
      if (!this.reground(old)) ed.rebuild();
      // (the panel and the arrows again: the kept river's speed text and controls as they are now)
      this.refresh();
    }
  }
  /**
   * A structure of the water works (FEAT-235 W2, world/gen/terrain/pathStructures.js) put on the picked path at its picked waypoint:
   * linked to it (its place along it), placed and fitted by it when the scene builds (its width, depth, its turn across
   * the flow). One undo step.
   */
  addPathStructure(type) {
    const T = this.cur();
    if (!T || !PATH_STRUCTURES[type]) return;
    const ed = this.ed, C = ed.ctx;
    const D = layerFor(T.p);
    const r = D.rivers?.[+this.river.pick];
    if (!r || r.points.length < 2) return;
    const prof = pathProfile(r, D.water ?? -0.2);
    const i = Math.max(0, Math.min(prof.length - 1, +this.river.wp || 0));
    // (at the last waypoint: a little before it, still on the path)
    const s = Math.max(0, Math.min(prof[prof.length - 1].s - 0.5, prof[i].s));
    const ti = C.scene.objects.indexOf(T.ob);
    ed.snapshot();
    const o = { type, params: defaultParams(type), rotation: 0, ignite: false, onPath: { path: r.id, s: Math.round(s * 1000) / 1000, ...(ti >= 0 ? { terrain: ti } : {}) } };
    C.scene.objects.push(o);
    ed.rebuild();
    this.hint(`${PATH_STRUCTURES[type].label} put on ${r.name} at waypoint ${i + 1} (${o.onPath.s} m along it): its width the path's, it follows the path when you edit it. Edit world: pick it for its other values, drag it along the path.`);
    this.refresh();
  }
  /** Remove a kept river from the list (the painted water stays; the arrows go). */
  removeRiver() {
    const T = this.cur();
    if (!T) return;
    const D = layerFor(T.p);
    if (!(D.rivers?.length > +this.river.pick)) return;
    this.ed.snapshot();
    D.rivers.splice(+this.river.pick, 1);
    this.river.pick = Math.max(0, Math.min(D.rivers.length - 1, +this.river.pick));
    T.ob.params.layer = encodeLayer(D);
    this.ed.rebuild();
    // (the panel and the arrows again: the river gone from the list)
    this.refresh();
  }
  /** The route drawn: a highway, rail line, path or canal laid into the layer and kept in its list (one undo step). */
  layRoute() {
    const T = this.cur();
    const P = this.routePts ?? [];
    this.routePts = [];
    if (!T || P.length < 2) return this.drawRoad(T);
    const ed = this.ed;
    const ground = groundSampler(terrainField(T.p, ed.ctx.sim.world.h));
    const D = layerFor(T.p);
    const R = this.route;
    if (this.tool === 'railway') R.kind = 'railway';
    applyStroke(D, { tool: 'route', points: P, kind: R.kind, width: R.width, shoulder: R.shoulder, surface: R.surface, depth: R.depth, base: T.p.base ?? 1, name: R.name || undefined, ...(R.kind === 'air' ? { altitude: R.altitude } : {}), lanes: R.lanes, height: R.height, station: R.station, roundabout: R.roundabout, crossing: R.crossing, trafficLights: R.trafficLights, streetlight: R.streetlight, waypoints: R.waypoints, showcase: R.showcase || undefined }, ground);
    ed.snapshot();
    const old = { ...T.ob.params };
    T.ob.params.layer = encodeLayer(D);
    if (!this.reground(old)) ed.rebuild();
    this.route.pick = Math.max(0, (D.routes?.length ?? 1) - 1);
    this.hint(`Route laid (${R.kind}): ${P.length} points, ${R.width} m wide, ${R.surface}.`);
    this.refresh();
  }
  /** The lava stream drawn: a channel of molten lava carved into the layer (one undo step). */
  layLava() {
    const T = this.cur();
    const P = this.lavaPts ?? [];
    this.lavaPts = [];
    if (!T || P.length < 2) return this.drawRoad(T);
    const ed = this.ed;
    const ground = groundSampler(terrainField(T.p, ed.ctx.sim.world.h));
    const D = layerFor(T.p);
    const R = this.lava;
    applyStroke(D, { tool: 'lava', points: P, width: R.width, depth: R.depth, flow: R.flow, base: T.p.base ?? 1 }, ground);
    ed.snapshot();
    const old = { ...T.ob.params };
    T.ob.params.layer = encodeLayer(D);
    if (!this.reground(old)) ed.rebuild();
    this.hint(`Lava stream laid: ${P.length} points, ${R.width} m wide, depth ${R.depth} m.`);
    this.refresh();
  }
  /** Change a kept route's properties (saved at once; lay it again to reshape the strip). */
  setRouteProp(key, val) {
    const T = this.cur();
    if (!T) return;
    const D = layerFor(T.p);
    const r = D.routes?.[+this.route.pick];
    if (!r) return;
    const next = normalizeRoute({ ...r, [key]: val }, +this.route.pick);
    if (next) {
      D.routes[+this.route.pick] = next;
      const ed = this.ed;
      ed.snapshot();
      T.ob.params.layer = encodeLayer(D);
      ed.rebuild();
      this.refresh();
    }
  }
  /** Remove a kept route from the list (the painted strip stays; the name and properties go). */
  /** The picked swarm region taken away (the Swarm brush's list). */
  removeSwarm() {
    const T = this.cur();
    if (!T) return;
    const D = layerFor(T.p);
    if (!(D.swarms?.length > +this.swarm.pick)) return;
    this.ed.snapshot();
    const old = { ...T.ob.params };
    D.swarms.splice(+this.swarm.pick, 1);
    this.swarm.pick = Math.max(0, Math.min(D.swarms.length - 1, +this.swarm.pick));
    T.ob.params.layer = layerEmpty(D) ? null : encodeLayer(D);
    if (!this.reground(old)) this.ed.rebuild();
    this.refresh();
  }
  /** A swarm kind picked: its defaults (density, reach, mix). */
  swarmKind(kind) {
    const d = SWARM_DEFAULTS[kind] ?? SWARM_DEFAULTS.insects;
    Object.assign(this.swarm, { kind, density: d.density, near: d.near, mix: { ...d.mix } });
    this.refresh();
  }

  removeRoute() {
    const T = this.cur();
    if (!T) return;
    const D = layerFor(T.p);
    if (!(D.routes?.length > +this.route.pick)) return;
    this.ed.snapshot();
    D.routes.splice(+this.route.pick, 1);
    this.route.pick = Math.max(0, Math.min(D.routes.length - 1, +this.route.pick));
    T.ob.params.layer = encodeLayer(D);
    this.ed.rebuild();
    this.refresh();
  }

  /**
   * The River tool: a kept water path's waypoint under the pointer picked (its fields in the panel)
   * and dragged; let go, the path is laid again along its new points (FEAT-235 W1). → handled.
   */
  waypointDown(e, T) {
    let h = null;
    let bd = 12;
    for (const hd of this.handleList) {
      const [sx, sy, sz] = this.screen(hd.p);
      if (sz > 1) continue;
      const d = Math.hypot(sx - e.clientX, sy - e.clientY);
      if (d < bd) (bd = d), (h = hd);
    }
    if (!h || h.n === undefined) return false;
    const k = +this.river.pick;
    const r = layerFor(T.p).rivers?.[k];
    if (!r) return false;
    this.river.wp = h.n;
    let moved = false;
    let to = null;
    this.drag = {
      move: (ev) => {
        if (!moved && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 3) return;
        const p = this.terrainPoint(ev, T);
        if (!p) return;
        moved = true;
        to = [r2(p[0]), r2(p[1])];
        const hd = this.handleList.find((q) => q.n === h.n);
        if (hd) {
          hd.p = this.drape(T, to[0], to[1], 0.3);
          const g = this.handles.geometry;
          g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.handleList.flatMap((q) => q.p)), 3));
        }
      },
      up: () => {
        this.drag = null;
        if (!moved || !to) return void this.refresh();
        const points = r.points.map((P, n) => (n === h.n ? to : P.slice()));
        this.relayRiver(k, normalizeRiver({ ...r, points }, k));
        this.hint(`Waypoint ${h.n + 1} moved: the path laid again along it, its old channel filled.`);
      },
    };
    this.refresh();
    return true;
  }

  /* ---------------- areas: picking and their handles ---------------- */
  areaDown(e, T, q) {
    const ed = this.ed;
    const TE = ed.terrain;
    const a = T.areas[TE.area];
    // a handle of the picked area under the pointer?
    let h = null;
    let bd = 12;
    for (const hd of this.handleList) {
      const [sx, sy, sz] = this.screen(hd.p);
      if (sz > 1) continue;
      const d = Math.hypot(sx - e.clientX, sy - e.clientY);
      if (d < bd) (bd = d), (h = hd);
    }
    if (a && h && h.kind === 'point' && e.ctrlKey && areaPolygon(resolveArea(a)).length > 3) {
      // (Ctrl + click on a corner: away with it)
      ed.snapshot();
      const P = areaPolygon(resolveArea(a)).map((p) => p.slice());
      P.splice(h.n, 1);
      a.points = P;
      return ed.rebuild();
    }
    if (a && !h && q && e.shiftKey && resolveArea(a).shape === 'polygon') {
      ed.snapshot();
      a.points = insertPolygonPoint(areaPolygon(resolveArea(a)), ...toArea(resolveArea(a), q[0], q[1]));
      return ed.rebuild();
    }
    // inside the picked area: drag it by its centre
    if (a && !h && q && areaInside(resolveArea(a), q[0], q[1]) > 0) h = { kind: 'centre' };
    if (!h) {
      // another area (the topmost there), or none
      const j = q ? areaAt(T.areas, q[0], q[1]) : -1;
      TE.area = j;
      this.refresh();
      return;
    }
    const before = ed.state();
    const grab = q && h.kind === 'centre' ? [q[0] - resolveArea(a).x, q[1] - resolveArea(a).z] : [0, 0];
    let moved = false;
    this.drag = {
      move: (ev) => {
        if (!moved && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 3) return;
        const p = this.terrainPoint(ev, T);
        if (!p) return;
        moved = true;
        Object.assign(a, dragArea(a, h, p[0], p[1], grab));
        TE.drawOutlines();
        this.drawHandles(T);
      },
      up: () => {
        this.drag = null;
        if (!moved) return;
        ed.undo.push(before);
        ed.redo.length = 0;
        ed.rebuild();
      },
    };
  }

  /* ---------------- drawing ---------------- */
  drawRing(T) {
    const g = this.ring.geometry;
    if (!this.cursor || this.tool === 'areas') {
      g.setFromPoints([]);
      return;
    }
    let r = this.tool === 'road' ? this.road.width / 2 : this.tool === 'river' ? this.river.width / 2 : this.tool === 'route' || this.tool === 'railway' ? this.route.width / 2 : this.tool === 'seaRoute' ? 1 : this.brush.radius;
    // (the brush paints at least a cell, so the ring shows the effective radius, not a smaller one)
    if (this.tool !== 'road' && this.tool !== 'river' && this.tool !== 'route' && this.tool !== 'railway') {
      const cell = layerFor(T.p).cell;
      r = Math.max(r, cell * 0.5);
    }
    const [cx, cz] = this.cursor;
    const pts = [];
    for (let k = 0; k <= 48; k++) {
      const a = (k / 48) * Math.PI * 2;
      pts.push(new THREE.Vector3(...this.drape(T, cx + Math.cos(a) * r, cz + Math.sin(a) * r, 0.12)));
    }
    g.setFromPoints(pts);
    this.ring.material.color.set(PREVIEW[this.tool] ?? 0xffffff);
    if (this.tool === 'road' || this.tool === 'river' || this.tool === 'route' || this.tool === 'railway') this.drawRoad(T);
    if (this.tool === 'seaRoute') this.sea.draw(T);
  }
  drawPreview(T, D, cells) {
    const n = cells.size;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const base = new THREE.Color(this.tool === 'paint' ? new THREE.Color(...surfaceColor(this.brush.surface)) : PREVIEW[this.tool] ?? 0xffffff);
    let j = 0;
    for (const [c, w] of cells) {
      const x = D.x0 + ((c % D.nx) + 0.5) * D.cell, z = D.z0 + (Math.floor(c / D.nx) + 0.5) * D.cell;
      const p = this.drape(T, x, z, 0.1);
      pos.set(p, j * 3);
      const f = this.tool === 'paint' || this.tool === 'vegetation' || this.tool === 'ivy' ? (w >= 0.4 ? 1 : 0.25) : 0.35 + 0.65 * w;
      col.set([base.r * f, base.g * f, base.b * f], j * 3);
      j++;
    }
    const g = this.preview.geometry;
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeBoundingSphere();
    // (a point's size, attenuated, is in units of half the view's height at a distance of 1: a cell across)
    this.preview.material.size = (D.cell * 0.95) / Math.tan(((this.ed.ctx.view.camera.fov ?? 50) * Math.PI) / 360);
  }
  clearPreview() {
    const g = this.preview.geometry;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(0), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(0), 3));
  }
  drawRoad(T) {
    const live = this.tool === 'river' ? (this.riverPts ?? []) : this.tool === 'route' || this.tool === 'railway' ? (this.routePts ?? []) : this.roadPts;
    const pts = T ? [...live, ...(this.cursor && live.length ? [this.cursor] : [])].map(([x, z]) => new THREE.Vector3(...this.drape(T, x, z, 0.15))) : [];
    this.roadLine.geometry.setFromPoints(this.tool === 'road' ? pts : []);
    this.routeLine.geometry.setFromPoints(this.tool === 'route' || this.tool === 'railway' ? pts : []);
    this.riverLine.geometry.setFromPoints(this.tool === 'river' ? pts : []);
  }
  /** The flow arrows of the terrain's rivers: direction and strength (cyan slow → yellow → white fast). */
  drawFlow(T = this.cur()) {
    const g = this.flowSegs.geometry;
    if (!T || !this.on()) return void g.setFromPoints([]);
    const D = layerFor(T.p);
    const pos = [], col = [];
    const slow = new THREE.Color(0x3fd0ff), mid = new THREE.Color(0x6dffb0), fast = new THREE.Color(0xfff07a);
    for (const r of D.rivers ?? []) {
      const half = r.width / 2;
      for (const a of riverArrows(r, Math.max(0.8, r.width * 0.6))) {
        for (const side of [-1, 0, 1]) {
          if (side && r.width < 2) continue;
          const ox = -a.dz * half * 0.55 * side, oz = a.dx * half * 0.55 * side;
          const at = (u) => new THREE.Vector3(...this.drape(T, a.x + ox + a.dx * u, a.z + oz + a.dz * u, 0.25));
          const len = 0.5 + 1.3 * a.strength;
          const head = at(len), tail = at(-0.2), l = at(len * 0.45);
          const w = 0.18 + 0.35 * a.strength;
          for (const [p, q] of [[tail, head], [head, new THREE.Vector3(l.x - a.dz * w, l.y, l.z + a.dx * w)], [head, new THREE.Vector3(l.x + a.dz * w, l.y, l.z - a.dx * w)]]) {
            pos.push(p.x, p.y, p.z, q.x, q.y, q.z);
            const c = a.strength < 0.5 ? slow.clone().lerp(mid, a.strength * 2) : mid.clone().lerp(fast, (a.strength - 0.5) * 2);
            for (let k = 0; k < 2; k++) col.push(c.r, c.g, c.b);
          }
        }
      }
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeBoundingSphere();
  }
  /** The picked area's handles (the Areas tool). */
  drawHandles(T = this.cur()) {
    const a = T && this.tool === 'areas' ? T.areas[this.ed.terrain.area] : null;
    this.handleList = a ? areaHandles(a).map((hd) => ({ ...hd, p: this.drape(T, hd.x, hd.z, 0.2) })) : [];
    // (the River tool: the picked water path's waypoints, its picked one orange; none while one is being drawn)
    const rv = T && this.tool === 'river' && !this.riverPts?.length ? layerFor(T.p).rivers?.[+this.river.pick] : null;
    if (rv) this.handleList = rv.points.map(([x, z], n) => ({ kind: n === +this.river.wp ? 'centre' : 'point', n, x, z, p: this.drape(T, x, z, 0.3) }));
    const COL = { centre: [1, 0.7, 0.28], width: [0.3, 0.8, 1], depth: [0.3, 0.8, 1], turn: [0.4, 1, 0.45], point: [1, 1, 1] };
    const g = this.handles.geometry;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.handleList.flatMap((hd) => hd.p)), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.handleList.flatMap((hd) => COL[hd.kind])), 3));
  }

  /* ---------------- keys ---------------- */
  key(e) {
    const ed = this.ed;
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') return void (e.preventDefault(), e.shiftKey ? ed.doRedo() : ed.doUndo());
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyY') return void (e.preventDefault(), ed.doRedo());
    if (this.tool === 'areas' && ed.terrain.area >= 0) {
      if (e.code === 'Escape') return void ((ed.terrain.area = -1), this.refresh());
      if (ed.terrain.key(e)) return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyV') return this.toggleTilt();
    if (e.code === 'KeyM') return void ((this.topo.on = !this.topo.on), this.refresh());
    if (e.code === 'KeyW') return void ((this.wind.on = !this.wind.on), this.refresh());
    if (e.code === 'KeyF') return this.fit();
    if (e.code === 'BracketLeft' || e.code === 'BracketRight') {
      const b = this.brush;
      b.radius = r2(Math.max(0.3, Math.min(40, b.radius * (e.code === 'BracketLeft' ? 1 / 1.2 : 1.2))));
      this.gui?.controllersRecursive().forEach((c) => c.updateDisplay());
      const T = this.cur();
      if (T) this.drawRing(T);
      return;
    }
    if (this.tool === 'seaRoute' && this.sea.key(e)) return;
    if (this.tool === 'road' || this.tool === 'river' || this.tool === 'route' || this.tool === 'railway' || this.tool === 'lava' || this.tool === 'lavaStream' || this.tool === 'lavaRiver') {
      const pts = this.tool === 'road' ? this.roadPts : this.tool === 'river' ? (this.riverPts ??= []) : this.tool === 'route' || this.tool === 'railway' ? (this.routePts ??= []) : (this.lavaPts ??= []);
      if (e.code === 'Enter') return void (e.preventDefault(), this.layPolyline());
      if (e.code === 'Escape') return void ((pts.length = 0), this.drawRoad(this.cur()), this.hint(''));
      if (e.code === 'Backspace') return void (e.preventDefault(), pts.pop(), this.drawRoad(this.cur()));
    }
    const n = e.code.match(/^Digit(\d)$/)?.[1];
    if (n != null && TOOLS[(+n + 9) % 10]) this.setTool(TOOLS[(+n + 9) % 10][0]);
  }

  setTool(t) {
    if (this.tool === 'road' && t !== 'road') this.roadPts = [];
    if (this.tool === 'seaRoute' && t !== 'seaRoute') this.sea.clear();
    if ((this.tool === 'route' || this.tool === 'railway') && t !== 'route' && t !== 'railway') this.routePts = [];
    if (t === 'railway' && this.route.kind !== 'railway') Object.assign(this.route, { ...ROUTE_DEFAULTS.railway, kind: 'railway' });
    if (this.tool === 'river' && t !== 'river') { this.riverPts = []; this.drawFlow(this.cur()); }
    if ((this.tool === 'lava' || this.tool === 'lavaStream' || this.tool === 'lavaRiver') && t !== this.tool) this.lavaPts = [];
    this.tool = t;
    // (the 📍 walk-in start's pin cursor, FEAT-308: editor/surfaceBrush.js)
    this.surf?.pinCursor?.(t === 'walkstart');
    this.refresh();
  }
  hint(t) {
    if (this.hintEl) this.hintEl.textContent = t ?? '';
  }
  /** A tool's label ('🌋 Lava stream') and its preview colour. */
  toolLabel(t) {
    return TOOLS.find(([k]) => k === t)?.[1] ?? t;
  }
  previewColor(t) {
    return t === 'paint' ? new THREE.Color(...surfaceColor(this.brush.surface)).getHex() : PREVIEW[t] ?? 0xffffff;
  }

  /* ---------------- the panel ---------------- */
  /** The panel and the view's drawings again (the terrain, its areas, the layer as they are now). */
  refresh() {
    if (!this.on()) return;
    const ed = this.ed;
    this.ensure();
    const T = this.cur();
    ed.terrain.drawOutlines();
    this.drawHandles(T);
    this.drawRoad(T);
    this.drawFlow(T);
    const P = this.panel;
    const scroll = P.scrollTop;
    this.gui?.destroy();
    this.gui = null;
    P.replaceChildren();
    const terrains = this.terrains();
    P.append(el('h3', {}, '⛰ Terrain', el('span', { class: 'muted' }, ed.ctx.scene.name ?? '')));
    if (terrains.length > 1)
      P.append(
        el('select', { title: 'The terrain you edit', onchange: (e) => ((this.k = +e.target.value), (ed.sel = this.k), (ed.terrain.area = -1), this.fit(), this.refresh()) }, ...terrains.map((t) => el('option', { value: t.k, selected: t.k === this.k }, `${t.node.params?.name ?? 'Terrain'} #${t.k + 1} (${t.node.params?.width ?? 30} × ${t.node.params?.depth ?? 30} m)`))),
      );
    // the ✂ cut-away (a section view: a place underground or indoors, its floors under the roof seen and painted) and
    // the 📍 walk-in start, at the top where they are looked for (FEAT-308)
    P.append(this.surf.panelRow());
    if (!T) {
      const busy = !!this.taking;
      const built = this.codeGround();
      P.append(
        el('p', { class: 'muted' }, built ? 'This scene has no terrain: its ground is built in code. Take it over to shape the real landscape with the brushes and areas (its buildings, quays, trees and props stay as they are).' : 'This scene has no terrain: its ground is built in code. Take it over to shape the real landscape with the brushes and areas (its buildings, quays, trees and props stay as they are), or lay a new flat terrain over the world.'),
        el('div', { class: 'row' }, el('button', { class: 'wide', id: 'takeOverGround', disabled: busy, title: 'Sample the scene’s ground (its heights, surfaces and water) into a terrain that then lays it: the brushes, areas, roads and water edit it. Saving the scene keeps it.', onclick: () => this.takeOver() }, '⛰ Take over this ground'), ...(built ? [] : [el('button', { class: 'wide', disabled: busy, onclick: () => this.newTerrain() }, '+ New terrain')])),
      );
      this.progressEl = el('p', { class: 'hint' }, this.taking?.line ?? '');
      P.append(this.progressEl);
      // (no terrain: the brushes paint on the surface under the cursor all the same, FEAT-264: editor/surfaceBrush.js)
      P.append(el('p', { class: 'muted small' }, 'Or paint right here: the brushes go on the surface under the cursor (a floor, under the ✂ cut-away a floor under a roof, a deck, a wall). 🌿 Ivy and 🪨 Boulders: right-click an object › 🌿 Ivy / 🪨 Boulders (painted on it in 📦 Objects).'));
      if (this.tool !== 'walkstart' && !SURFACE_TOOLS.has(this.tool)) this.tool = 'paint';
    }
    if (T?.p.heightmap && this.tookOver) P.append(el('p', { class: 'hint' }, this.tookOver));
    // (a placed city or airport made into the scene's own objects, FEAT-269: editor/cityBakeTools.js)
    P.append(...cityBakeRows(this));
    // (the place's city's own settings: its cars as flow beyond, its buses' hours, FEAT-247: editor/cityLifeRows.js)
    P.append(...cityLifeRows(this));
    // the view (Top, Tilt 3D, Fit and Wind are in the top bar's View menu)
    if (T)
      P.append(
        el('div', { class: 'row' }, el('button', { class: this.topo.on ? 'on' : '', title: 'A topographic map over the ground: contour lines, the ground by height or by what it is, the trees (M)', onclick: () => ((this.topo.on = !this.topo.on), this.refresh()) }, '🗺 Map'), el('button', { class: this.run.on ? 'on' : '', title: 'Run the weather here at its speed: the trees sway, the rain falls, the snow builds, the ground gets wet', onclick: () => this.runWeather(!this.run.on) }, this.run.on ? '⏸ Weather' : '▶ Weather')),
        el('p', { class: 'muted small' }, 'Wheel: zoom · right drag: pan · [ ]: brush size · 1–0: tools · Ctrl+Z: undo · Top, Tilt 3D, Fit and Wind: the ▦ View menu (V, F, W)'),
      );
    // the tools, under the Brushes and Polyline menus
    const num = (k) => (TOOLS.findIndex(([q]) => q === k) + 1) % 10;
    P.append(
      el(
        'div',
        { class: 'toolgroups' },
        ...TOOL_GROUPS.map(([g, label, keys0]) => {
          // (no terrain: only the brushes that paint on a surface)
          const keys = T ? keys0 : keys0.filter((k) => SURFACE_TOOLS.has(k));
          if (!keys.length) return '';
          const on = keys.includes(this.tool);
          return el(
            'details',
            { class: 'toolgroup', open: on },
            el('summary', { title: g === 'objects' ? 'Brushes for an object: paint on a wall, a ruin, a rock, a building' : '' }, `${label}`, el('span', { class: 'muted small' }, on ? ` · ${TOOLS.find(([k]) => k === this.tool)?.[1] ?? ''}` : ` (${keys.length})`)),
            el('div', { class: 'tools' }, ...keys.map((k) => { const [, l, t] = TOOLS.find(([q]) => q === k); return el('button', { class: this.tool === k ? 'on' : '', title: `${t} (${num(k)})`, onclick: () => this.setTool(k) }, l); })),
          );
        }),
      ),
    );
    this.hintEl = el('p', { class: 'hint' });
    P.append(this.hintEl);
    const box = el('div', { class: 'gui' });
    P.append(box);
    const gui = (this.gui = new GUI({ container: box, title: TOOLS.find(([k]) => k === this.tool)?.[1] ?? 'Terrain', width: 330 }));
    // (a field of the terrain changed: undo goes back to the scene before it)
    const before = ed.state();
    const change = () => {
      ed.undo.push(before);
      ed.redo.length = 0;
      ed.rebuild();
    };
    const b = this.brush;
    const redraw = () => T && this.drawRing(T);
    if (this.tool === 'walkstart') {
      this.hint('📍 The pointer is a pin: click a floor and the walk-through starts there, facing the way the camera looks (a roof over a place underground: the floor under it; a wall: at its foot). Saved with the scene.');
    } else if (!T && this.tool === 'lava') {
      gui.add(this.lava, 'width', 0.5, 20, 0.1).name('Width (m)');
      gui.add(this.lava, 'depth', 0.2, 6, 0.05).name('Depth (m)');
      this.hint('🌋 Drag along the floor: a channel dug to the depth and filled with molten lava, its banks basalt.');
    } else if (this.tool === 'areas') {
      ed.terrain.folder(gui, T.ob, change);
      this.hint('Click an area to pick it · drag its centre, its blue handles to size it, the green one to turn it · Shift+click: a corner on a polygon’s edge, Ctrl+click a corner: away · Del · Ctrl+D');
    } else if (this.tool === 'road') {
      gui.add(this.road, 'width', 0.5, 20, 0.1).name('Width (m)').onChange(redraw);
      gui.add(this.road, 'shoulder', 0, 10, 0.1).name('Shoulders (m, blending in)');
      gui.add(this.road, 'surface', ['gravel', 'paving', 'soil', 'sand', 'mud', 'rock', 'volcanic', 'ash']).name('Surface');
      gui.add({ lay: () => this.layRoad() }, 'lay').name('Lay the road (Enter)');
      this.hint('Click the points of the road · Enter or double click lays it · Backspace: its last point · Esc: drop it');
    } else if (this.tool === 'river') {
      // a water path (FEAT-235 W1, world/gen/terrain/waterPaths.js): its kind gives its lining and banks
      const R = this.river;
      const D0 = layerFor(T.p);
      if (!R.ownLevel) R.level = D0.water ?? -0.2;
      const waters = ['', ...T.areas.filter((a) => a && SURFACES[a.surface]?.fluid === 'water').map((a) => a.name)];
      const nf = gui.addFolder('New path');
      nf.add(R, 'kind', PATH_KINDS).name('Kind').onChange((k) => {
        Object.assign(R, { lining: PATH_KIND_DEFAULTS[k].lining, bankHeight: PATH_KIND_DEFAULTS[k].bankHeight });
        this.refresh();
      });
      nf.add(R, 'width', PATH_LIMITS.width[0], 60, 0.1).name('Width (m)').onChange(redraw);
      nf.add(R, 'depth', 0.2, 6, 0.05).name('Depth under the water (m)');
      nf.add(R, 'bankHeight', 0, 4, 0.05).name('Banks over the water (m)');
      nf.add(R, 'lining', PATH_LININGS).name('Lining');
      nf.add(R, 'bank', ['mud', 'sand', 'gravel', 'rock']).name('Earth bank surface');
      nf.add(R, 'ownLevel').name('Its own water level').onChange(() => this.refresh());
      if (R.ownLevel) nf.add(R, 'level', -30, 60, 0.05).name('Level at the start (m over the base)');
      nf.add(R, 'fall', 0, 60, 0.05).name('Fall to the end (m)');
      nf.add(R, 'flow', 0, 1000, 0.01).name('Flow (m³/s; 0: by its fall)');
      nf.add(R, 'source', PATH_SOURCES).name('Source');
      if (waters.length > 1) nf.add(R, 'sourceArea', waters).name('Fed from (pond, lake)');
      nf.add(R, 'mouth', PATH_MOUTHS).name('Runs out into');
      if (waters.length > 1) nf.add(R, 'mouthArea', waters).name('Its mouth (pond, lake)');
      nf.add(R, 'name').name('Name');
      const drawn = D0.rivers ?? [];
      const sp = el('p', { class: 'muted small' });
      const showSpeed = () => {
        const keep = drawn[R.pick];
        const nw = { ...R, level: R.ownLevel ? R.level : null };
        const a = riverSpeed(nw), b = keep ? riverSpeed(keep) : null;
        sp.textContent = (R.source === 'none' ? 'New path: still water' : R.flow > 0 ? `New path: ${(R.flow * 1000).toFixed(0)} l/s, ${a.toFixed(2)} m/s` : 'New path: its flow by its fall (laid, the panel gives it)') + (keep ? ` · ${keep.name}: ${b.toFixed(2)} m/s` : '');
      };
      showSpeed();
      gui.add({ lay: () => this.layRiver() }, 'lay').name('Lay the path (Enter)');
      gui.onChange?.(showSpeed);
      if (drawn.length) {
        const rf = gui.addFolder('Water paths in this terrain');
        R.pick = Math.min(+R.pick || 0, drawn.length - 1);
        rf.add(R, 'pick', Object.fromEntries(drawn.map((r, k) => [`${k + 1}. ${r.name} (${r.kind})`, k]))).name('Path').onChange(() => ((R.wp = 0), this.refresh()));
        const cur = drawn[R.pick];
        if (cur) {
          const view = { name: cur.name, kind: cur.kind, width: cur.width, depth: cur.depth, bankHeight: cur.bankHeight, lining: cur.lining, ownLevel: cur.level != null, level: cur.level ?? D0.water ?? -0.2, fall: cur.fall, flow: cur.flow, bank: cur.bank, source: cur.source, sourceArea: cur.sourceArea, mouth: cur.mouth, mouthArea: cur.mouthArea };
          rf.add(view, 'name').name('Name').onFinishChange((v) => this.setRiverProp('name', v));
          rf.add(view, 'kind', PATH_KINDS).name('Kind').onChange((v) => this.setRiverProp('kind', v));
          rf.add(view, 'width', PATH_LIMITS.width[0], 60, 0.1).name('Width (m)').onFinishChange((v) => this.setRiverProp('width', v));
          rf.add(view, 'depth', 0.2, 6, 0.05).name('Depth (m)').onFinishChange((v) => this.setRiverProp('depth', v));
          rf.add(view, 'bankHeight', 0, 4, 0.05).name('Banks over the water (m)').onFinishChange((v) => this.setRiverProp('bankHeight', v));
          rf.add(view, 'lining', PATH_LININGS).name('Lining').onChange((v) => this.setRiverProp('lining', v));
          rf.add(view, 'ownLevel').name('Its own water level').onChange((v) => this.setRiverProp('level', v ? view.level : null));
          if (view.ownLevel) rf.add(view, 'level', -30, 60, 0.05).name('Level at the start (m)').onFinishChange((v) => this.setRiverProp('level', v));
          rf.add(view, 'fall', 0, 60, 0.05).name('Fall to the end (m)').onFinishChange((v) => this.setRiverProp('fall', v));
          rf.add(view, 'flow', 0, 1000, 0.01).name('Flow (m³/s; 0: by its fall)').onFinishChange((v) => this.setRiverProp('flow', v));
          rf.add(view, 'bank', ['mud', 'sand', 'gravel', 'rock']).name('Earth bank surface').onChange((v) => this.setRiverProp('bank', v));
          rf.add(view, 'source', PATH_SOURCES).name('Source').onChange((v) => this.setRiverProp('source', v));
          if (waters.length > 1) rf.add(view, 'sourceArea', waters).name('Fed from (pond, lake)').onChange((v) => this.setRiverProp('sourceArea', v));
          rf.add(view, 'mouth', PATH_MOUTHS).name('Runs out into').onChange((v) => this.setRiverProp('mouth', v));
          if (waters.length > 1) rf.add(view, 'mouthArea', waters).name('Its mouth (pond, lake)').onChange((v) => this.setRiverProp('mouthArea', v));
          // its waypoints: each its own width, depth, level or bed, banks and lining (blank: the path's)
          R.wp = Math.max(0, Math.min(cur.points.length - 1, +R.wp || 0));
          const wf = rf.addFolder(`Waypoint ${R.wp + 1} of ${cur.points.length} (drag it in the view)`);
          wf.add(R, 'wp', Object.fromEntries(cur.points.map((_, n) => [`${n + 1}`, n]))).name('Waypoint').onChange(() => this.refresh());
          const q = cur.wp?.[R.wp] ?? {};
          const speeds = pathSpeeds(cur, D0.water ?? -0.2);
          const wv = { width: q.width ?? cur.width, depth: q.depth ?? cur.depth, bankHeight: q.bankHeight ?? cur.bankHeight, lining: q.lining ?? cur.lining, level: q.level ?? cur.level ?? D0.water ?? -0.2, ownLevel: q.level != null, clear: () => this.relayRiver(+R.pick, normalizeRiver({ ...cur, wp: (cur.wp ?? []).map((o, n) => (n === R.wp ? {} : o)) }, +R.pick)) };
          wf.add(wv, 'width', PATH_LIMITS.width[0], 60, 0.1).name('Width here (m)').onFinishChange((v) => this.setWaypointProp(R.wp, 'width', v));
          wf.add(wv, 'depth', 0.2, 6, 0.05).name('Depth here (m)').onFinishChange((v) => this.setWaypointProp(R.wp, 'depth', v));
          wf.add(wv, 'bankHeight', 0, 4, 0.05).name('Banks here (m)').onFinishChange((v) => this.setWaypointProp(R.wp, 'bankHeight', v));
          wf.add(wv, 'lining', PATH_LININGS).name('Lining from here').onChange((v) => this.setWaypointProp(R.wp, 'lining', v));
          wf.add(wv, 'ownLevel').name('Its own water level').onChange((v) => this.setWaypointProp(R.wp, 'level', v ? wv.level : null));
          if (wv.ownLevel) wf.add(wv, 'level', -30, 60, 0.05).name('Water level here (m)').onFinishChange((v) => this.setWaypointProp(R.wp, 'level', v));
          wf.add(wv, 'clear').name('Back to the path’s values');
          // its structures (FEAT-235 W2): a gate, a weir, a wheel, a lock or a culvert put on it here, following it
          const SV = (this.pathStructure ??= { type: 'sluice' });
          wf.add(SV, 'type', Object.fromEntries(Object.entries(PATH_STRUCTURES).map(([k, d]) => [d.label, k]))).name('Structure');
          wf.add({ add: () => this.addPathStructure(SV.type) }, 'add').name('+ Structure at this waypoint');
          const on = (ed.ctx.scene?.objects ?? []).filter((o) => o.onPath?.path === cur.id);
          if (on.length) wf.add({ n: on.map((o) => `${PATH_STRUCTURES[o.type]?.label ?? BANK_STRUCTURES[o.type]?.label ?? o.type} at ${o.onPath.s} m`).join(' · ') }, 'n').name('On this path').disable();
          const info = el('p', { class: 'muted small' }, `${cur.name}: ${cur.points.length} waypoints · ${(pathFlow(cur, D0.water) * 1000).toFixed(0)} l/s · ${speeds.map((v) => v.toFixed(2)).join(' → ')} m/s`);
          rf.add({ remove: () => this.removeRiver() }, 'remove').name('Remove path (keep the water)');
          P.append(info);
          this.riverInfoEl = info;
        }
      }
      box.append(sp);
      this.hint('Click the points of a water path · Enter or double click lays it · Backspace: its last point · Esc: drop it · a kept path: drag its waypoints, pick one for its own width, depth, level · arrows: the flow');
    } else if (this.tool === 'station') {
      stationPanel(this, gui, P);
    } else if (this.tool === 'lava') {
      gui.add(this.lava, 'width', 0.5, 60, 0.1).name('Width (m)').onChange(redraw);
      gui.add(this.lava, 'depth', 0.2, 6, 0.05).name('Depth (m)');
      gui.add(this.lava, 'flow', 0.05, 1000, 0.05).name('Flow (m³/s)');
      gui.add({ lay: () => this.layLava() }, 'lay').name('Lay the lava stream (Enter)');
      this.hint('Click the points of the lava stream · Enter or double click lays it · Backspace: its last point · Esc: drop it · off the terrain (a floor, under a roof): drag along it');
    } else if (this.tool === 'seaRoute') {
      this.sea.panel(gui, T, P);
    } else if (this.tool === 'route' || this.tool === 'railway') {
      const R = this.route;
      if (this.tool === 'railway' && R.kind !== 'railway') Object.assign(R, { ...ROUTE_DEFAULTS.railway, kind: 'railway' });
      if (this.tool === 'route') gui.add(R, 'kind', ROUTE_KINDS).name('Kind').onChange((k) => { const dflt = ROUTE_DEFAULTS[k]; if (dflt) Object.assign(R, dflt); this.refresh(); });
      gui.add(R, 'width', ROUTE_LIMITS.width[0], ROUTE_LIMITS.width[1], 0.1).name('Width (m)').onChange(redraw);
      gui.add(R, 'shoulder', ROUTE_LIMITS.shoulder[0], ROUTE_LIMITS.shoulder[1], 0.1).name('Shoulders (m, blending in)');
      gui.add(R, 'surface', ['grass', 'soil', 'mud', 'sand', 'gravel', 'paving', 'rock', 'snow', 'water']).name('Surface');
      if (R.kind === 'river') gui.add(R, 'depth', ROUTE_LIMITS.depth[0], ROUTE_LIMITS.depth[1], 0.05).name('Depth (m)');
      // (an air route: its cruising height; its airports are put on it with 🚏 Station, FEAT-238 RT5)
      if (R.kind === 'air') gui.add(R, 'altitude', 30, 13000, 10).name('Cruising height (m)');
      gui.add(R, 'lanes', ROUTE_LIMITS.lanes[0], ROUTE_LIMITS.lanes[1], 1).name('Lanes (1: one way)');
      gui.add(R, 'height', ROUTE_LIMITS.height[0], ROUTE_LIMITS.height[1], 0.5).name('Height (m: bridge over 0, underground under 0)');
      gui.add(R, 'station', ROUTE_STATIONS).name('Station (at its ends)');
      gui.add(R, 'roundabout').name('Roundabout at its waypoints');
      gui.add(R, 'crossing').name('Pedestrian crossing (splits it)');
     gui.add(R, 'trafficLights').name('Traffic lights at the crossing');
      gui.add(R, 'streetlight', ROUTE_LIGHTS).name('Streetlights');
      gui.add(R, 'waypoints').name('Waypoints for the AI');
      gui.add(R, 'showcase').name('Showcase object (bus stop, streetlight, sign, fountain…)');
      gui.add(R, 'name').name('Name (new route)');
      const drawnR = (T.p.layer?.routes ?? layerFor(T.p).routes ?? []);
      if (drawnR.length) {
        const uf = gui.addFolder('Routes in this terrain');
        R.pick = Math.min(+R.pick || 0, drawnR.length - 1);
        uf.add(R, 'pick', Object.fromEntries(drawnR.map((r, k) => [`${k + 1}. ${r.name} (${r.kind})`, k]))).name('Route').onChange(() => this.refresh());
        const cur = drawnR[+R.pick];
        if (cur) {
          const view = { name: cur.name, width: cur.width, shoulder: cur.shoulder, surface: cur.surface, depth: cur.depth, lanes: cur.lanes, height: cur.height, station: cur.station, roundabout: cur.roundabout, crossing: cur.crossing, trafficLights: cur.trafficLights, streetlight: cur.streetlight, waypoints: cur.waypoints, showcase: cur.showcase };
          uf.add(view, 'width', ROUTE_LIMITS.width[0], ROUTE_LIMITS.width[1], 0.1).name('Width (m)').onFinishChange((v) => this.setRouteProp('width', v));
          uf.add(view, 'shoulder', ROUTE_LIMITS.shoulder[0], ROUTE_LIMITS.shoulder[1], 0.1).name('Shoulders (m, blending in)').onFinishChange((v) => this.setRouteProp('shoulder', v));
          uf.add(view, 'surface', ['grass', 'soil', 'mud', 'sand', 'gravel', 'paving', 'rock', 'snow', 'water']).name('Surface').onChange((v) => this.setRouteProp('surface', v));
          if (cur.kind === 'river') uf.add(view, 'depth', ROUTE_LIMITS.depth[0], ROUTE_LIMITS.depth[1], 0.05).name('Depth (m)').onFinishChange((v) => this.setRouteProp('depth', v));
          if (cur.kind === 'air') uf.add({ altitude: cur.altitude }, 'altitude', 30, 13000, 10).name('Cruising height (m)').onFinishChange((v) => this.setRouteProp('altitude', v));
          // (a road's traffic, WP-TRAFFIC2: every road has the defaults unless it says none; its density × the curve,
          // 0: none; the 🚆 Routing pane has the same slider: world/transport/routes/roadTrafficHook.js)
          if (ROAD_KINDS.has(cur.kind)) {
            const raw = cur.traffic;
            const tv = { on: !(raw === false || raw?.on === false), scale: raw && typeof raw === 'object' && raw.scale != null ? +raw.scale : raw == null ? kindScale(cur.kind) : 1 };
            const keep = (patch) => this.setRouteProp('traffic', keptTraffic({ ...(raw && typeof raw === 'object' ? raw : {}), ...patch }));
            uf.add(tv, 'on').name('Traffic (off: none)').onChange((v) => keep({ on: !!v }));
            uf.add(tv, 'scale', 0, SCALE_MAX, 0.05).name('Traffic density (× the day’s curve, 0: none)').onFinishChange((v) => keep({ scale: v }));
            // (its speed limit, km/h: its vehicles' (world/transport/routes/flow.js); 0: its kind's own. A city's streets read
            // theirs from src/files/rules/cityRules.json roads, the number their speed limit signs show: FEAT-412)
            const lv = { limit: raw && typeof raw === 'object' && raw.limit > 0 ? +raw.limit : 0 };
            uf.add(lv, 'limit', 0, 130, 5).name('Speed limit (km/h; 0: the road’s own)').onFinishChange((v) => keep({ limit: v > 0 ? v : undefined }));
          }
          uf.add(view, 'lanes', ROUTE_LIMITS.lanes[0], ROUTE_LIMITS.lanes[1], 1).name('Lanes (1: one way)').onFinishChange((v) => this.setRouteProp('lanes', v));
          uf.add(view, 'height', ROUTE_LIMITS.height[0], ROUTE_LIMITS.height[1], 0.5).name('Height (m: bridge / underground)').onFinishChange((v) => this.setRouteProp('height', v));
          uf.add(view, 'station', ROUTE_STATIONS).name('Station').onChange((v) => this.setRouteProp('station', v));
          uf.add(view, 'roundabout').name('Roundabout').onChange((v) => this.setRouteProp('roundabout', v));
          uf.add(view, 'crossing').name('Crossing').onChange((v) => this.setRouteProp('crossing', v));
           uf.add(view, 'trafficLights').name('Traffic lights at the crossing').onChange((v) => this.setRouteProp('trafficLights', v));
          uf.add(view, 'streetlight', ROUTE_LIGHTS).name('Streetlights').onChange((v) => this.setRouteProp('streetlight', v));
          uf.add(view, 'waypoints').name('Waypoints for the AI').onChange((v) => this.setRouteProp('waypoints', v));
          uf.add(view, 'showcase').name('Showcase object (bus stop, streetlight, sign…)').onFinishChange((v) => this.setRouteProp('showcase', v));
          uf.add({ remove: () => this.removeRoute() }, 'remove').name('Remove this route');
          const info = el('p', { class: 'muted small' }, `${cur.name} (${cur.kind}): ${cur.points.length} points · ${cur.width} m wide · ${cur.surface}${cur.stops?.length ? ` · stations: ${cur.stops.map((q) => q.name).join(', ')} (🚏 Station)` : ''}`);
          P.append(info);
        }
      }
      gui.add({ lay: () => this.layRoute() }, 'lay').name('Lay the route (Enter)');
      this.hint(this.tool === 'railway' ? 'Click the points of the railway · Enter or double click lays it · Backspace: its last point · Esc: drop it · a ballast strip for the tracks' : 'Click the points of the route · Enter or double click lays it · Backspace: its last point · Esc: drop it · a highway is a wide paved strip, a rail line a ballast strip, a canal a dug water channel');
    } else {
      gui.add(b, 'radius', 0.3, 40, 0.1).name('Radius (m)  [ ]').onChange(redraw);
      if (this.tool !== 'paint' && this.tool !== 'vegetation' && this.tool !== 'reef' && this.tool !== 'dune' && this.tool !== 'swarm' && this.tool !== 'ivy') gui.add(b, 'strength', 0.02, this.tool === 'smooth' || this.tool === 'flatten' ? 1 : 10, 0.01).name(this.tool === 'smooth' || this.tool === 'flatten' ? 'Strength (1: fully)' : this.tool === 'erase' ? 'Strength' : 'Strength (m)');
      gui.add(b, 'falloff', 0, 1, 0.05).name('Falloff (0: a hard edge)');
      if (this.tool === 'flatten') {
        gui.add(b, 'fixed').name('At a height (else: where it begins)');
        gui.add(b, 'height', -10, 20, 0.05).name('Height (m above the base)');
      }
      if (this.tool === 'paint') gui.add(b, 'surface', SURFACE_KEYS).name('Surface');
      if (this.tool === 'reef') {
        // (PLAN3 HG, world/gen/terrain/reef.js: only under water; its life comes with it, near the eye)
        gui.add(this.reef, 'strength', 0.05, 1, 0.05).name('Strength (1: fully)');
        gui.add(this.reef, 'depth', 0.6, 10, 0.1).name('Its flat under the water (m)');
        gui.add(this.reef, 'crest', 0, 4, 0.05).name('Its crest, seaward (m)');
        gui.add(this.reef, 'life', 0, 3, 0.1).name('Sea life (× a reef’s; 0: none; its small fish too)');
      }
      if (this.tool === 'swarm') {
        // (PLAN3 HM d, world/gen/terrain/swarmPaint.js: a population in a painted region, spawned near the eye, posed in the GPU)
        const sw = this.swarm;
        gui.add(sw, 'kind', { 'Insects': 'insects', 'Small fish schools (in water only)': 'fish' }).name('Kind').onChange((v) => this.swarmKind(v));
        gui.add(sw, 'density', SWARM_LIMITS.density[0], SWARM_LIMITS.density[1], 0.1).name(sw.kind === 'fish' ? 'Schools per 100 m²' : 'Swarms per 100 m²');
        gui.add(sw, 'near', SWARM_LIMITS.near[0], SWARM_LIMITS.near[1], 1).name('Spawned within (m of the eye)');
        const mf = gui.addFolder('Species mix (shares)');
        for (const k of speciesOf(sw.kind)) {
          sw.mix[k] ??= 0;
          mf.add(sw.mix, k, 0, 1, 0.05).name(SWARM_SPECIES[k].label);
        }
        const T = this.cur();
        const regions = T ? decodeLayer(T.p.layer)?.swarms ?? [] : [];
        if (regions.length) {
          const rf = gui.addFolder(`Regions (${regions.length})`);
          const names = Object.fromEntries(regions.map((r, k) => [`${r.name} · ${r.kind} · ${r.area} m²`, k]));
          sw.pick = Math.min(+sw.pick, regions.length - 1);
          rf.add(sw, 'pick', names).name('Region');
          rf.add({ remove: () => this.removeSwarm() }, 'remove').name('Remove this region');
        }
      }
      if (this.tool === 'dune') {
        // (world/gen/terrain/dunePaint.js: the Dunes scene's dunes, of a material)
        gui.add(this.dune, 'surface', DUNE_SURFACES).name('Dune material');
        gui.add(this.dune, 'rows', 1, 6, 1).name('Rows across the wind');
        gui.add(this.dune, 'height', 0.2, 6, 0.1).name('Dune height (m)');
        gui.add(this.dune, 'dir', 0, 360, 5).name('Wind towards (°)');
        gui.add(this.dune, 'blowout').name('A blow-out through the first row');
        gui.add(this.dune, 'paths', 0, 4, 1).name('Paths through them');
        gui.add(this.dune, 'marram', 0, 1, 0.05).name('Marram grass (share)');
      }
      if (this.tool === 'ivy') {
        // (world/gen/terrain/ivyPaint.js: vines routed over the ground, leaves from its procedural texture; steep cliffs become a climbable rock face)
        gui.add(this.ivy, 'kind', IVY_KINDS).name('Plant');
        gui.add(this.ivy, 'density', 0.05, 1, 0.05).name('Leaf density');
        gui.add(this.ivy, 'climb').name('Climbable where steep (rock face)');
      }
      if (this.tool === 'vegetation') {
        // the forests (PLAN3 CW): their trees, undergrowth and forest floor in one click
        const ff = gui.addFolder('Forests (fill the fields below)');
        const names = { needle: '🌲 Needle forest (spruce, fir, pine)', broadleaf: '🌳 Oak and mixed broadleaf', jungle: '🌴 Jungle (giants, palms, lianas, ferns)', bamboo: '🎋 Bamboo grove (clumps of culms)' };
        for (const [k, v] of Object.entries(FORESTS)) ff.add({ go: () => (Object.assign(this.veg, v), this.refresh()) }, 'go').name(names[k] ?? k);
        // (and the fields beside them, FEAT-473: sim/crops.js)
        ff.add({ go: () => (Object.assign(this.veg, CROP_FIELDS.corn), this.refresh()) }, 'go').name('🌽 Corn field (maize in rows, broken where it is gone through)');
        for (const k of VEG_KEYS) {
          if (k === 'vegSeed') continue;
          const s = VEG_PARAMS[k];
          (s.options ? gui.add(this.veg, k, s.options) : gui.add(this.veg, k, s.min, s.max, s.step)).name(s.label);
        }
        this.hint('Each stroke plants these (trees none and nothing else: clears the planting, the areas’ too)');
      } else this.hint(TOOLS.find(([k]) => k === this.tool)?.[2] ?? '');
    }
    // (no terrain: the surface's brushes only; the map, the wind, the water and the ground are a terrain's)
    if (!T) return void (P.scrollTop = scroll);
    this.mapFolder(gui);
    this.windFolder(gui);
    viewOptionsChanged('scene');
    this.weatherFolder(gui);
    this.natureFolder(gui);
    // water: the painted water's level, the base surface's
    const D = decodeLayer(T.ob.params.layer);
    const fw = gui.addFolder('Water level').close();
    const lv = { get painted() { return D?.water ?? T.p.level ?? -0.2; }, set painted(v) { const L = layerFor(T.p); L.water = v; T.ob.params.layer = encodeLayer(L); } };
    fw.add(lv, 'painted', -10, 20, 0.05).name('Painted water (m above the base)').onFinishChange(change);
    T.ob.params.level ??= T.p.level;
    fw.add(T.ob.params, 'level', -10, 20, 0.05).name('Base water / lava (m)').onFinishChange(change);
    // the open sea at the base water level: its tide, the wind's fetch over it (PLAN3 CX: sim/seaState.js)
    for (const k of ['sea', 'tideRange', 'fetch']) {
      const s = MODELS.terrain.params[k];
      T.ob.params[k] ??= s.value;
      (typeof s.value === 'boolean' ? fw.add(T.ob.params, k) : fw.add(T.ob.params, k, s.min, s.max, s.step)).name(s.label).onFinishChange(change);
    }
    // the ground itself
    const fg = gui.addFolder('Ground (the terrain’s own)').close();
    for (const k of ['width', 'depth', 'base', 'surface', 'moisture', 'tall', 'edge', 'seed']) {
      const s = MODELS.terrain.params[k];
      T.ob.params[k] ??= s.value;
      (s.options ? fg.add(T.ob.params, k, s.options) : fg.add(T.ob.params, k, s.min, s.max, s.step)).name(s.label).onFinishChange(change);
    }
    // the brush layer
    const fl = gui.addFolder('Brush layer').close();
    const stats = layerStats(D);
    fl.add({ s: stats }, 's').name('Cells').disable();
    fl.add({ clear: async () => { if (!D || !(await askConfirm('Clear everything the brushes did on this terrain?', { ok: 'Clear', danger: true }))) return; ed.snapshot(); T.ob.params.layer = null; ed.rebuild(); } }, 'clear').name('Clear the brush layer');
    P.scrollTop = scroll;
    this.drawTopo(T);
    this.showWind(this.wind.on);
  }

  /* ---------------- the topographic map (PLAN3 CW) ---------------- */
  mapFolder(gui) {
    const f = gui.addFolder('🗺 Topographic map (M)');
    if (!this.topo.on) f.close();
    const redraw = () => this.drawTopo();
    f.add(this.topo, 'on').name('Show it').onChange(() => this.refresh());
    f.add(this.topo, 'interval', 0.1, 20, 0.1).name('Contour interval (m)').onFinishChange(redraw);
    f.add(this.topo, 'mode', { 'By height': 'height', 'By ground (materials)': 'materials', 'Run-off and floods': 'flow', 'Lines only': 'none' }).name('Colour').onChange(redraw);
    f.add(this.topo, 'flood', 0.1, 5, 0.1).name('Flood: the water rising (m)').onFinishChange(redraw);
    f.add(this.topo, 'trees').name('Trees and plants').onChange(redraw);
  }
  /** The map over the ground as it is now (its legend too); hidden when it is off. */
  drawTopo(T = this.cur()) {
    const show = this.topo.on && !!T && this.on();
    this.topoOverlay.show(show);
    this.legend.hidden = !show;
    if (!show) return;
    const w = this.ed.ctx.sim?.world;
    if (!w) return;
    const F = terrainField(T.p, w.h);
    const G = topoGrid(F);
    const lines = contourLines(G, Math.max(0.05, this.topo.interval));
    // where the rain runs and gathers, the low ground a rise of the water floods (PLAN3 CX), and where
    // the simulation has it running now (the rain water's field, sim/rainPuddles.js)
    if (this.topo.mode === 'flow') flowLayer(G, this.topo.flood, w, T);
    // the trees in the terrain's box (their trunk's foot, their crown's reach)
    const trees = [];
    if (this.topo.trees)
      for (const t of w.trees ?? []) {
        const s0 = t.segs?.[0];
        if (!s0) continue;
        const [lx, , lz] = T.frame.toLocal(...s0.a);
        if (Math.abs(lx) > T.p.width / 2 || Math.abs(lz) > T.p.depth / 2) continue;
        let r = 0.5;
        for (let n = 0; n < t.segs.length; n += 4) r = Math.max(r, Math.hypot(t.segs[n].b[0] - s0.a[0], t.segs[n].b[2] - s0.a[2]));
        trees.push({ x: s0.a[0], y: s0.a[1], z: s0.a[2], r, kind: t.kind });
      }
    this.topoOverlay.setTop(!this.tilt);
    this.topoOverlay.draw(G, lines, { mode: this.topo.mode, trees, toWorld: (x, y, z) => T.frame.toWorld(x, y, z), lift: w.h * 0.6 + 0.04, SURFACE_KEYS, showTrees: this.topo.trees });
    const items = legendItems(G, this.topo.mode === 'none' ? 'height' : this.topo.mode, SURFACE_KEYS, trees.map((t) => t.kind));
    const hex = (c) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('');
    this.legend.replaceChildren(
      el('h4', {}, this.topo.mode === 'materials' ? 'Ground and vegetation' : this.topo.mode === 'flow' ? 'Run-off and floods' : 'Height and vegetation'),
      el('div', { class: 'item' }, el('span', { class: 'sw line' }), `Contours every ${this.topo.interval} m (thick: every ${+(this.topo.interval * 5).toFixed(2)} m)`),
      ...items.map(([c, label]) => el('div', { class: 'item' }, el('span', { class: 'sw', style: `background:${hex(c)}` }), label)),
      el('div', { class: 'muted small' }, `${G.min.toFixed(1)}–${G.max.toFixed(1)} m above the world's ground · ${lines.length} contour levels · ${trees.length} trees`),
    );
    this.lastTopo = { levels: lines.length, trees: trees.length, cells: G.nx * G.nz };
  }

  /* ---------------- the wind on the map and in the view (PLAN3 DE) ---------------- */
  windFolder(gui) {
    const f = gui.addFolder('🌬 Wind on the map (W)');
    if (!this.wind.on) f.close();
    const redraw = () => this.drawWind();
    // (Wind on and off: the View menu)
    f.add(this.wind, 'mode', { 'Arrows': 'arrows', 'Streamlines': 'streamlines' }).name('As').onChange(redraw);
    f.add(this.wind, 'above', 0.5, 40, 0.5).name('Height over the ground (m)').onFinishChange(redraw);
    f.add(this.wind, 'spacing', 1, 20, 0.5).name('Spacing (m)').onFinishChange(redraw);
  }
  /** The wind shown (and drawn again twice a second while it is: the weather may be running) or hidden. */
  showWind(on) {
    const show = !!on && this.on() && !!this.cur();
    this.windOverlay.show(show);
    this.windLegendEl.hidden = !show;
    clearInterval(this.windTimer);
    this.windTimer = null;
    if (!show) return;
    this.drawWind();
    this.windTimer = setInterval(() => {
      if (!this.on() || !this.wind.on) return this.showWind(false);
      if (this.ed.ctx.state?.running) this.drawWind();
    }, 500);
  }
  /** The wind over the terrain as it is now: arrows or streamlines, their legend. */
  drawWind(T = this.cur()) {
    const sim = this.ed.ctx.sim;
    if (!T || !sim?.world) return;
    const t0 = performance.now();
    const F = (this.windF?.p === T.p && this.windF.h === sim.world.h ? this.windF : (this.windF = { p: T.p, h: sim.world.h, F: terrainField(T.p, sim.world.h) })).F;
    const ground = groundSampler(F);
    const W = this.wind;
    const o = { width: T.p.width, depth: T.p.depth, spacing: W.spacing, above: W.above, ground, toWorld: (x, y, z) => T.frame.toWorld(x, y, z), toLocal: (x, y, z) => T.frame.toLocal(x, y, z) };
    const lift = sim.world.h * 0.6 + 0.1;
    let shapes, max = 0;
    if (W.mode === 'streamlines') {
      const lines = streamlines(sim, { ...o, seedEvery: W.spacing * 2, step: Math.max(0.5, W.spacing / 3), steps: 40 });
      for (const L of lines) for (const v of L.speeds) max = Math.max(max, v);
      shapes = streamShapes(lines, { lift, head: Math.max(0.4, W.spacing * 0.25) });
    } else {
      const S = windSamples(sim, o);
      max = S.max;
      shapes = arrowShapes(S, { flat: !this.tilt, lift });
    }
    this.windOverlay.setTop(!this.tilt);
    this.windOverlay.draw(shapes);
    const Wx = sim.weather ?? {};
    const hex = (c) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('');
    this.windLegendEl.replaceChildren(
      el('h4', {}, `Wind ${W.above} m over the ground`),
      ...windLegend(max).map(([c, label]) => el('div', { class: 'item' }, el('span', { class: 'sw', style: `background:${hex(c)}` }), label)),
      el('div', { class: 'muted small' }, `The weather's: ${Wx.windSpeed ?? 0} m/s towards ${Wx.windDir ?? 0}° · here up to ${max.toFixed(1)} m/s`),
    );
    this.lastWind = { mode: W.mode, max, segs: shapes.lines.length / 6, ms: performance.now() - t0 };
  }

  /* ---------------- the weather, seen at once (PLAN3 CW) ---------------- */
  /** The scene's weather here: set it and it is in the simulation and the view at once (no rebuild). */
  weatherFolder(gui) {
    const C = this.ed.ctx;
    const W = C.weatherHere?.();
    if (!W) return;
    const f = gui.addFolder('☁ Weather (seen at once)');
    if (!this.run.on) f.close();
    const apply = () => {
      C.applyWeather?.();
      if (this.wind.on) this.drawWind();
      this.hint(`Weather: ${W.ambient} °C, wind ${W.windSpeed} m/s towards ${W.windDir}°, ${W.rain} mm/h ${W.ambient <= 0 ? 'snow' : 'rain'}, ${W.season}${this.run.on ? ` · running ×${this.run.speed}` : ' · ▶ Weather runs it'}`);
    };
    f.add(W, 'windSpeed', 0, 35, 0.1).name('Wind (m/s)').onChange(apply);
    f.add(W, 'windDir', 0, 360, 5).name('Wind towards (°)').onChange(apply);
    f.add(W, 'rain', 0, 50, 0.5).name('Rain / snow (mm/h; snow at ≤ 0 °C)').onChange(apply);
    f.add(W, 'ambient', -25, 45, 0.5).name('Temperature (°C)').onChange(apply);
    f.add(W, 'humidity', 0, 1, 0.01).name('Humidity').onChange(apply);
    f.add(W, 'sunshine', 0, 1, 0.05).name('Sunshine').onChange(apply);
    f.add(W, 'fog', 0, 1, 0.01).name('Fog').onChange(apply);
    W.time ??= 12;
    f.add(W, 'time', 0, 23.99, 0.25).name('Time of day (h)').onChange(apply);
    f.add(W, 'season', ['spring', 'summer', 'autumn', 'winter']).name('Season').onChange((s) => {
      // (a season's typical day: its air, rain, sun; the rest as set)
      const S = SEASONS[s];
      if (S) for (const k of ['ambient', 'humidity', 'sunshine']) W[k] = S[k];
      gui.controllersRecursive().forEach((c) => c.updateDisplay());
      apply();
    });
    // the preview run: the simulation at a speed, the snow and its melt faster still
    f.add(this.run, 'speed', 1, 200, 1).name('Run at (× real time)').onChange(() => this.run.on && (C.state.timeScale = this.run.speed));
    f.add(this.run, 'snowSpeed', 1, 600, 1).name('Snow builds / melts faster (×)').onChange((v) => ((W.snowSpeed = v), apply()));
    f.add({ go: () => this.runWeather(!this.run.on) }, 'go').name(this.run.on ? '⏸ Stop the weather' : '▶ Run the weather');
    f.add({ reset: () => (this.runWeather(false), C.restart()) }, 'reset').name('⟲ Back to the ground as edited');
  }
  /**
   * Nature's forces (PLAN3 CZ: sim/nature.js), started here at the middle of the view (where the
   * camera looks): an earthquake (its magnitude; under the sea: its tsunami too), a tsunami, a
   * tornado (its EF) or a dust devil, a meteor strike (its size), a meteor shower, a comet. The
   * simulation runs to show it (▶ Weather's run at real time if it was stopped).
   */
  natureFolder(gui) {
    const C = this.ed.ctx;
    const f = gui.addFolder('🌋 Nature’s forces').close();
    const N = (this.natureP ??= { magnitude: 6.8, undersea: false, height: 4, ef: 2, size: 0.5 });
    const here = () => {
      const t = C.view?.controls?.target;
      if (!t) return null;
      const l = C.view.root ? C.view.root.worldToLocal(t.clone()) : t;
      return [l.x, l.z];
    };
    const go = (a, what) => {
      const sim = C.sim;
      if (!sim?.world) return;
      natureAction(sim, a);
      if (!C.state.running) {
        C.state.timeScale = 1;
        C.state.running = true;
      }
      this.hint(`${what}: started (the simulation runs to show it)`);
    };
    f.add(N, 'magnitude', 3, 9.5, 0.1).name('Quake magnitude (M)');
    f.add(N, 'undersea').name('…under the sea (a tsunami)');
    f.add({ q: () => go({ earthquake: { magnitude: N.magnitude, epicentre: here(), undersea: N.undersea || undefined } }, `An M ${N.magnitude} earthquake`) }, 'q').name('〰 Earthquake here');
    f.add(N, 'height', 0.5, 20, 0.5).name('Tsunami height (m)');
    f.add({ t: () => go({ tsunami: { height: N.height } }, `A ${N.height} m tsunami`) }, 't').name('🌊 Tsunami');
    f.add(N, 'ef', 0, 5, 1).name('Tornado strength (EF)');
    f.add({ t: () => go({ tornado: { strength: N.ef, at: here() } }, `An EF${N.ef} tornado`) }, 't').name('🌪 Tornado here');
    f.add({ d: () => go({ dustDevil: { at: here() } }, 'A dust devil') }, 'd').name('Dust devil here');
    f.add(N, 'size', 0.1, 3, 0.05).name('Meteor size (m)');
    f.add({ m: () => go({ meteor: { size: N.size, at: here() } }, `A ${N.size} m meteor`) }, 'm').name('☄ Meteor strike here');
    f.add({ s: () => go({ meteorShower: { duration: 180 } }, 'A meteor shower') }, 's').name('✨ Meteor shower');
    f.add({ c: () => go({ comet: C.sim?.world?.nature?.comet ? false : { az: 250, alt: 22 } }, 'A comet') }, 'c').name('Comet in the sky (on / off)');
  }

  /** Run (or stop) the simulation here, at the preview's speed: the weather's effect seen at once. */
  runWeather(on) {
    const C = this.ed.ctx;
    this.run.on = !!on;
    if (on) {
      this.run.scale0 ??= C.state.timeScale;
      C.state.timeScale = this.run.speed;
      const W = C.weatherHere?.();
      if (W) W.snowSpeed = this.run.snowSpeed;
      C.applyWeather?.();
    } else if (this.run.scale0 != null) {
      C.state.timeScale = this.run.scale0;
      this.run.scale0 = null;
    }
    C.state.running = this.run.on;
    if (this.on()) this.refresh();
  }
}

/** What a layer holds, in words. */
export function layerStats(D) {
  if (!D) return 'none yet';
  let h = 0, s = 0, v = 0;
  for (let c = 0; c < D.dh.length; c++) {
    if (Math.abs(D.dh[c]) >= 0.005) h++;
    if (D.surf[c]) s++;
    if (D.veg[c]) v++;
  }
  return `${h} shaped, ${s} painted, ${v} planted (${D.cell} m)`;
}

// (for the tests: an empty layer over a terrain of these params)
export { emptyLayer };
