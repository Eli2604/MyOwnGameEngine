import * as THREE from 'three';
import { lod, updateEvery } from './lod.js';
import { raycastDrawn, nearestVoxel, toSim } from './pickThings.js';
import { RigPointLight } from './lightRig.js';
import { mat, matUnique } from './materials.js';
import { mergeByMaterial } from './mergeStatic.js';
import { fileModel, pieceGeometry, cachedPieceGeometry } from './fileModels.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { drawsFrom, objectModel, objectFileReady, wantObjectFile } from './objectFiles.js';
import { CAMP_KIT, placeParts, loadPlaceParts, drawnPiece } from './placeParts.js';

const DRONE = 'vehicles/air/drone';
drawsFrom(DRONE);

/*
 * The camp's fixed housings (FEAT-491 stage 5, WP-PLACEPARTS4): the monitors' housings, screens and stands, the
 * operator's chair, the map's stand, screen and post, a floodlight's head, a jammer's whips and light, the solar park's
 * status light are the pieces of one library kit, buildings/parts/camp/kit (made by tools/authoring/makeCampParts.mjs from
 * this file at its REV), and their arrangement about the camp's points (the desk, the lamps, the jammers, the
 * container) the kit's drawing (its entry's generator.drawing), the cables' section too. Read when a camp, turbine or
 * park is first drawn (render/placeParts.js): what follows the sim stays here (the power: the screens, lamps, lights
 * and status lights switched; the rotor turning and yawing; the panels lost; the beacon's blink).
 */

/**
 * The camp island's objects as they are drawn (props of library/models/windTurbine.json, solarPark.json and
 * droneCamp.json; their state from sim/power.js on the world): the turbine's tower, nacelle and
 * rotor from its 📦 object's file (public/library/objects/machines/energy/wind-turbine, FEAT-200: its pieces
 * on its rig's pivots, its levels of detail), turning with the wind and yawing into it; the solar park's panels on their frames (one
 * instanced mesh: a panel blown away is gone from it); the camp's monitors, map, floodlights,
 * drones on their pads, radio mast and jammers, lit while the camp has power and dark when it
 * has none. The cables from the turbine and the park run along the ground to the camp.
 *
 * Level of detail (render/lod.js, by the size on the screen; render/props.js hides the whole of it
 * when it is under a pixel and drops its shadow when small): level 0 everything; level 1 no
 * frames, cables, antennas or drones, the rotor turned every other frame; level 2 the big shapes
 * only (tower, rotor, panels, monitors' glow), updated every fourth frame.
 */

const TURBINE_LOD = [70, 14];
const PARK_LOD = [80, 16];
const CAMP_LOD = [90, 18];

// (render/materials.js: by kind; a glowing one its own (its light switched and coloured), the rest shared)
const std = (color, roughness = 0.6, metalness = 0.2, extra = {}, kind = 'paint') => (extra.emissive != null ? matUnique : mat)(kind, { color, rough: roughness, metal: metalness, ...extra });

function mesh(geo, mat, parent, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

/** A thin cylinder from a to b. */
function strut(parent, a, b, r, mat, seg = 6) {
  const A = new THREE.Vector3(...a);
  const d = new THREE.Vector3(...b).sub(A);
  const m = mesh(new THREE.CylinderGeometry(r, r, d.length(), seg), mat, parent);
  m.position.copy(A).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return m;
}

/**
 * A cable on the ground along a path (points in the prop's frame; its section C, the kit's drawing.cable: { r, seg, y }).
 * A path's line, so drawn here (the showcase audit keeps the cable and the curve in code: data objects).
 */
function cable(parent, pts, mat, C) {
  const g = new THREE.Group();
  for (let k = 0; k + 1 < pts.length; k++) {
    const a = pts[k];
    const b = pts[k + 1];
    strut(g, [a[0], C.y, a[2]], [b[0], C.y, b[2]], C.r, mat, C.seg);
  }
  parent.add(g);
  // (its struts one mesh: PLAN3 GK, ENG-90)
  mergeByMaterial(g);
  return g;
}

/** The generator (sim/power.js) of a prop: the same object (owner) and kind. */
function generatorOf(world, pr, kind) {
  return (world?.generators ?? []).find((g) => g.owner === pr.owner && g.kind === kind) ?? null;
}

export class CampPowerDrawing {
  constructor(pr, world, levels) {
    this.pr = pr;
    this.world = world;
    this.group = new THREE.Group();
    this.levels = levels;
    this.state = {};
    this.level = 0;
    this.frame = 0;
    this.detail = []; // hidden from level 1
    this.fine = []; // hidden from level 2
    this.built = false; // (its kit's pieces put in: render/props.js filesReady waits for it)
  }
  /**
   * fn(kit) once the camp's kit is read (at once if it is: node, or a camp drawn before): kit { piece(name), D } (a piece
   * as drawn, uv kept; D the kit's drawing). A kit no maker wrote: fn not called, said once.
   */
  withKit(fn) {
    const go = () => {
      if (this.built) return;
      this.built = true;
      const F = placeParts(CAMP_KIT);
      if (!F?.drawing) return void console.warn(`campPower: no kit (${CAMP_KIT}): node tools/authoring/makeCampParts.mjs`);
      fn({ piece: (n) => drawnPiece(F.shapes.get(n), { uv: true }), D: F.drawing });
    };
    if (placeParts(CAMP_KIT)) go();
    else this.kitReady = loadPlaceParts(CAMP_KIT).then(go);
  }
  /** o one of its details (hidden from level 1), shown as its level says (its kit may come in later). → o */
  addDetail(o) {
    o.visible = this.level < 1;
    this.detail.push(o);
    return o;
  }
  /** Its level by its size on the screen (its middle `c` and radius `r`, in its own frame). */
  pickLevel(c, r) {
    const p = this.pr.p;
    const lv = lod.level(this.state, p[0] + c[0], p[1] + c[1], p[2] + c[2], r, this.levels);
    if (lv !== this.level) {
      this.level = lv;
      for (const o of this.detail) o.visible = lv < 1;
      for (const o of this.fine) o.visible = lv < 2;
    }
    this.frame++;
    return this.frame % updateEvery(lv, [1, 2, 4, 8]) === 0;
  }
  /**
   * A click on it (render/pick.js): the hidden voxel under the mesh there if there is one (the
   * turbine's tower and nacelle, the park's container), else none (the rotor, the panels, the
   * camp's screens are drawn only); and what it is (sim/inspectThings.js describes it from
   * sim/power.js): { distance, point, normal, voxel, thing } or null.
   */
  pick(ray, root) {
    this.group.updateMatrixWorld(true);
    const h = raycastDrawn(ray, this.group);
    if (!h) return null;
    const w = this.world;
    const voxel = nearestVoxel(w, toSim(root, h.point), Math.max(0.15, (w?.h ?? 0.1) * 1.5));
    const kind = { windTurbine: 'wind', solarPark: 'solar' }[this.pr.type];
    const thing = kind ? { kind: 'generator', gen: kind, owner: this.pr.owner } : { kind: 'grid', grid: this.pr.grid ?? 'camp' };
    return { ...h, voxel, thing };
  }
}

/**
 * The wind turbine from its file: its Tower, its Nacelle on its yaw pivot and its Rotor on its rotor pivot (the
 * entry's rig), each a mesh of the file's geometry at the drawing's level (its levels: lod1, lod2). Its Foundation
 * is the sim's voxels, drawn as they are. The file at its hub height; another hub height scales it.
 */
const TURBINE_FILE = { id: 'machines/energy/wind-turbine', ground: 0.6 }; // (its foundation goes 0.6 m into the ground: library/models/windTurbine.json)
export class TurbineDrawing extends CampPowerDrawing {
  constructor(pr, world) {
    super(pr, world, TURBINE_LOD);
    const paint = mat('paint', { color: 0xffffff, vertexColors: true, rough: 0.45, metal: 0.1, dirt: 0.15 });
    const none = new THREE.BufferGeometry();
    this.body = new THREE.Group();
    this.group.add(this.body);
    this.tower = mesh(none, paint, this.body);
    // the nacelle on its yaw bearing (its rotor towards +x in its own frame), the rotor turning about x
    this.nacelle = new THREE.Group();
    this.body.add(this.nacelle);
    this.nacelleMesh = mesh(none, paint, this.nacelle);
    this.rotor = new THREE.Group();
    this.nacelle.add(this.rotor);
    this.rotorMesh = mesh(none, paint, this.rotor);
    this.body.visible = false;
    this.ready = fileModel(TURBINE_FILE.id)
      .then((m) => {
        const pv = (n) => m.entry.rig?.pivots?.find((q) => q.name === n)?.at ?? [0, 0, 0];
        const yaw = pv('yaw'), rot = pv('rotor');
        const o = [yaw[0], TURBINE_FILE.ground, yaw[2]];
        const s = pr.hub / Math.max(1, yaw[1] - o[1]);
        this.body.scale.setScalar(s);
        this.body.position.set(-o[0] * s, -o[1] * s, -o[2] * s);
        this.nacelle.position.set(...yaw);
        this.rotor.position.set(rot[0] - yaw[0], rot[1] - yaw[1], rot[2] - yaw[2]);
        this.geo = (lv) => [cachedPieceGeometry(m, 'Tower', { level: lv }), cachedPieceGeometry(m, 'Nacelle', { level: lv, at: yaw }), cachedPieceGeometry(m, 'Rotor', { level: lv, at: rot })];
        this.shown = -1;
        this.showLevel();
        this.body.visible = true;
      })
      .catch((e) => console.warn('wind turbine: its file', e));
    // (the cable to the camp, along the ground: its section the kit's)
    this.withKit(({ D }) => pr.cable && this.addDetail(cable(this.group, pr.cable, std(0x1b1b1b, 0.8, 0, {}, 'rubber'), D.cable)));
    this.update(0);
  }

  /** Its meshes at the level it is drawn at (the file's levels: shared by every turbine). */
  showLevel() {
    if (!this.geo || this.shown === this.level) return;
    this.shown = this.level;
    [this.tower.geometry, this.nacelleMesh.geometry, this.rotorMesh.geometry] = this.geo(this.level);
  }

  update(dt) {
    const g = generatorOf(this.world, this.pr, 'wind');
    const H = this.pr.hub;
    const go = this.pickLevel([0, H * 0.6, 0], Math.max(this.pr.R, H * 0.6));
    this.showLevel();
    if (!g) return;
    // the rotor turns at the simulation's speed (smoothly, frame by frame; on the frames it is
    // updated at its level of detail, by all the time since)
    this.acc = (this.acc ?? 0) + dt;
    if (!go) return;
    this.angle = ((this.angle ?? g.angle ?? 0) + (g.omega ?? 0) * this.acc) % (Math.PI * 2);
    this.acc = 0;
    this.rotor.rotation.x = -this.angle;
    // the yaw: g.yaw the way it faces in the world (an x-z angle); the prop is turned by its heading
    if (g.yaw != null) this.nacelle.rotation.y = -g.yaw - (this.pr.heading ?? 0);
  }
}

/**
 * A solar park from its files (FEAT-200): every panel the one machines/energy/solar-panel (its Panel's glass and its Frame,
 * each one instanced draw over the park, the panel's middle at each of the park's points), the rack the one
 * machines/energy/solar-strut stretched along each rail and post of the park's layout (one merged draw). The layout (the
 * panels' points, the tilt, the rails and posts) is the park's (library/models/solarPark.json), the shapes the files'.
 */
export const PARK_FILES = { panel: 'machines/energy/solar-panel', strut: 'machines/energy/solar-strut' };

/** The rack's rails and posts, each [a, b, radius] in the park's frame (library/models/solarPark.json: as its voxels). */
export function parkRack(pr) {
  const out = [];
  const width = pr.columns * (pr.PW + 0.03);
  const run = pr.PL * Math.cos(pr.tilt);
  const rise = pr.PL * Math.sin(pr.tilt);
  const at = (u, v, y) => [pr.a[0] * u + pr.f[0] * v, y, pr.a[2] * u + pr.f[2] * v];
  for (let r = 0; r < pr.rows; r++) {
    const v0 = (r - (pr.rows - 1) / 2) * pr.rowSpacing;
    out.push([at(-width / 2, v0 + run / 2 - 0.1, pr.low), at(width / 2, v0 + run / 2 - 0.1, pr.low), 0.035]);
    out.push([at(-width / 2, v0 - run / 2 + 0.1, pr.low + rise - 0.06), at(width / 2, v0 - run / 2 + 0.1, pr.low + rise - 0.06), 0.035]);
    const posts = Math.max(2, Math.ceil(width / 2.2) + 1);
    for (let k = 0; k < posts; k++) {
      const u = -width / 2 + (width * k) / (posts - 1);
      out.push([at(u, v0 + run / 2 - 0.1, 0), at(u, v0 + run / 2 - 0.1, pr.low), 0.045]);
      out.push([at(u, v0 - run / 2 + 0.1, 0), at(u, v0 - run / 2 + 0.1, pr.low + rise - 0.06), 0.045]);
    }
  }
  return out;
}

/** The park's shapes from its files: { panel, frame, rack } geometries (the panel's and frame's shared, the rack its own). */
const _parkParts = new Map();
export function parkGeometries(pr) {
  const panelOf = (_parkParts.get('panel') ?? _parkParts.set('panel', fileModel(PARK_FILES.panel).then((M) => {
    // (about the glass's middle: the park's points are the panels' middles)
    const glass = pieceGeometry(M, 'Panel');
    glass.computeBoundingBox();
    const c = glass.boundingBox.getCenter(new THREE.Vector3());
    const panel = cachedPieceGeometry(M, 'Panel', { at: [c.x, c.y, c.z] });
    const frame = cachedPieceGeometry(M, 'Frame', { at: [c.x, c.y, c.z] });
    glass.dispose();
    // (the cells' map across its top: u along the row, v up the slope)
    if (!panel.getAttribute('uv')) {
      panel.computeBoundingBox();
      const b = panel.boundingBox, P = panel.getAttribute('position'), uv = new Float32Array(P.count * 2);
      for (let i = 0; i < P.count; i++) (uv[i * 2] = (P.getX(i) - b.min.x) / (b.max.x - b.min.x || 1)), (uv[i * 2 + 1] = (P.getZ(i) - b.min.z) / (b.max.z - b.min.z || 1));
      panel.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    }
    return { panel, frame };
  })).get('panel'));
  const strutOf = _parkParts.get('strut') ?? _parkParts.set('strut', fileModel(PARK_FILES.strut).then((M) => {
    const g = cachedPieceGeometry(M, 'Strut');
    g.computeBoundingBox();
    const b = g.boundingBox;
    // (its foot at its base's middle, its length up y, its radius across)
    return { g, foot: [(b.min.x + b.max.x) / 2, b.min.y, (b.min.z + b.max.z) / 2], len: b.max.y - b.min.y || 1, r: Math.max(b.max.x - b.min.x, b.max.z - b.min.z) / 2 || 0.04 };
  })).get('strut');
  return Promise.all([panelOf, strutOf]).then(([P, S]) => {
    const parts = [];
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), sc = new THREE.Vector3(), A = new THREE.Vector3(), d = new THREE.Vector3();
    const foot = new THREE.Matrix4().makeTranslation(-S.foot[0], -S.foot[1], -S.foot[2]);
    for (const [a, b, r] of parkRack(pr)) {
      A.set(...a);
      d.set(...b).sub(A);
      const L = d.length();
      if (L < 1e-6) continue;
      q.setFromUnitVectors(up, d.normalize());
      m.compose(A, q, sc.set(r / S.r, L / S.len, r / S.r)).multiply(foot);
      parts.push(S.g.clone().applyMatrix4(m));
    }
    const rack = parts.length ? mergeGeometries(parts, false) : new THREE.BufferGeometry();
    for (const g of parts) g.dispose();
    rack.computeBoundingSphere();
    return { panel: P.panel, frame: P.frame, rack };
  });
}

/** A solar park: the panels (instanced), their frames, its rack, the cable to the camp. */
export class ParkDrawing extends CampPowerDrawing {
  constructor(pr, world) {
    super(pr, world, PARK_LOD);
    const n = pr.panels.length;
    const cells = matUnique('glass', { color: 0x1d2c4c, rough: 0.22, metal: 0.35, transparent: false, opacity: 1 }); // (its map and colour set below)
    if (typeof document !== 'undefined' && document.createElement('canvas').getContext) {
      // the cells: 6 × 10 dark-blue squares with silver lines between
      const c = document.createElement('canvas');
      c.width = 96;
      c.height = 160;
      const x = c.getContext('2d');
      if (x) {
        x.fillStyle = '#c8ccd2';
        x.fillRect(0, 0, 96, 160);
        for (let i = 0; i < 6; i++)
          for (let j = 0; j < 10; j++) {
            x.fillStyle = (i + j) % 2 ? '#1a2848' : '#1c2b4e';
            x.fillRect(i * 16 + 1, j * 16 + 1, 14, 14);
          }
        const t = new THREE.CanvasTexture(c);
        t.colorSpace = THREE.SRGBColorSpace;
        cells.map = t;
        cells.color.set(0xffffff);
      }
    }
    // (the frame in the file's colour; the glass the cells' map)
    const frameMat = mat('aluminium', { color: 0xffffff, vertexColors: true, rough: 0.4, metal: 0.8 });
    const none = new THREE.BufferGeometry();
    this.panels = new THREE.InstancedMesh(none, cells, n);
    this.frames = new THREE.InstancedMesh(none, frameMat, n);
    const psi = Math.atan2(pr.f[0], pr.f[2]);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pr.tilt, psi, 0, 'YXZ'));
    // (the panels' middles in the model's frame, as the prop's group is: library/models/solarPark.json)
    this.mats = pr.panels.map((c) => new THREE.Matrix4().compose(new THREE.Vector3(...c), q, new THREE.Vector3(1, 1, 1)));
    this.mats.forEach((mm, k) => {
      this.panels.setMatrixAt(k, mm);
      this.frames.setMatrixAt(k, mm);
    });
    this.group.add(this.panels, this.frames);
    // the rack: a rail under the top and the bottom of each row, posts (as the voxels: library/models/solarPark.json), one mesh
    const steel = mat('steel', { color: 0xffffff, vertexColors: true, rough: 0.5, metal: 0.7, dirt: 0.2 });
    const rails = mesh(none, steel, this.group);
    this.detail.push(rails);
    this.panels.visible = this.frames.visible = rails.visible = false;
    this.ready = parkGeometries(pr)
      .then((G) => {
        this.panels.geometry = G.panel;
        this.frames.geometry = G.frame;
        rails.geometry = G.rack;
        this.panels.computeBoundingSphere();
        this.frames.computeBoundingSphere();
        this.panels.visible = this.frames.visible = true;
        rails.visible = this.level < 1;
      })
      .catch((e) => console.warn('solar park: its files', e));
    // the inverter's status light on the container (the kit's piece, its place by the container's), the cable to the camp
    this.withKit(({ piece, D }) => {
      const c = pr.container, L = D.park;
      this.led = this.addDetail(mesh(piece('park:led'), std(0x30ff60, 0.4, 0, { emissive: 0x30ff60, emissiveIntensity: 1.5 }), this.group, c[0], L.led[0], c[2] + (pr.containerExt?.[1] ?? L.ext) + L.led[1]));
      if (pr.cable) this.addDetail(cable(this.group, pr.cable, std(0x1b1b1b, 0.8, 0, {}, 'rubber'), D.cable));
    });
    this.update(0);
  }

  update() {
    const g = generatorOf(this.world, this.pr, 'solar');
    if (!this.pickLevel([0, 1, 0], Math.hypot(this.pr.columns * 1.1, this.pr.rows * this.pr.rowSpacing) / 2 + 1)) return;
    if (!g) return;
    // panels gone (sim/power.js counts them: their voxels): not drawn
    const dead = g.dead;
    if (dead && dead !== this.dead) {
      this.dead = dead;
      const zero = new THREE.Matrix4().makeScale(0, 0, 0);
      dead.forEach((d, k) => {
        this.panels.setMatrixAt(k, d ? zero : this.mats[k]);
        this.frames.setMatrixAt(k, d ? zero : this.mats[k]);
      });
      this.panels.instanceMatrix.needsUpdate = true;
      this.frames.instanceMatrix.needsUpdate = true;
    }
    if (!this.led) return; // (its kit not in yet)
    const on = g.state === 'producing';
    this.led.material.emissive.set(g.state === 'broken' ? 0xff3020 : on ? 0x30ff60 : 0xffa020);
    this.led.material.color.copy(this.led.material.emissive);
  }
}

/** A drone feed on a monitor: a little scene of the ground from above with a HUD (or nothing). */
function feedTexture(k) {
  if (typeof document === 'undefined' || !document.createElement('canvas').getContext) return null;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 80;
  const x = c.getContext('2d');
  if (!x) return null;
  const g = x.createLinearGradient(0, 0, 0, 80);
  g.addColorStop(0, ['#6f8a5a', '#7a8466', '#5f7a52', '#80845e'][k % 4]);
  g.addColorStop(1, '#3d4a35');
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 80);
  // fields and a track, seen from above
  x.strokeStyle = 'rgba(210,200,160,.7)';
  x.lineWidth = 3;
  x.beginPath();
  x.moveTo(0, 20 + k * 9);
  x.bezierCurveTo(40, 60 - k * 5, 80, 10 + k * 7, 128, 50);
  x.stroke();
  x.strokeStyle = '#38ff7a';
  x.lineWidth = 1;
  x.strokeRect(54, 30, 20, 20);
  x.fillStyle = '#38ff7a';
  x.font = 'bold 10px monospace';
  x.fillText(`D${k + 1}  ALT ${80 + k * 15}m`, 4, 10);
  x.fillText(`BAT ${92 - k * 7}%  GNSS`, 4, 76);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** The camp: monitors and map on the desk, floodlights, drones on their pads, the mast, the jammers. */
export class CampDrawing extends CampPowerDrawing {
  constructor(pr, world) {
    super(pr, world, CAMP_LOD);
    this.screens = [];
    this.lamps = [];
    this.lights = [];
    this.leds = [];
    this.jamLeds = [];
    this.withKit((K) => this.build(K));
  }

  /** Its things from the kit's pieces, laid as the kit's drawing says about the camp's points (the desk, lamps, pads, mast, jammers). */
  build({ piece, D }) {
    const pr = this.pr;
    const dark = std(0x26292c, 0.6, 0.5, {}, 'gunmetal');
    const metal = std(0x5a5f63, 0.5, 0.7, {}, 'gunmetal');
    // the monitors on the desk, facing east (+x) to the operator's chair
    const [dx, , dz] = pr.desk;
    const Mon = D.monitor;
    const per = Mon.perRow;
    for (let k = 0; k < pr.monitors; k++) {
      const col = k % per;
      const row = Math.floor(k / per);
      const z = dz + (col - (per - 1) / 2) * Mon.pitch;
      const y = Mon.y + row * Mon.rise;
      mesh(piece('monitor:housing'), dark, this.group, dx + Mon.housing, y, z);
      const feed = matUnique('screen', { color: 0x000000, rough: 0.3, metal: 0, emissive: 0xffffff, emissiveMap: feedTexture(k), emissiveIntensity: 1 });
      if (!feed.emissiveMap) feed.emissive.set(0x3a6a4a);
      const s = mesh(piece('monitor:screen'), feed, this.group, dx + Mon.screen, y, z);
      s.rotation.y = Math.PI / 2;
      this.screens.push(s);
      if (row === 0) this.fine.push(mesh(piece('monitor:stand'), metal, this.group, dx + Mon.stand[0], Mon.stand[1], z));
    }
    // the chair
    const C = D.chair;
    const chair = new THREE.Group();
    chair.position.set(dx + C.at[0], C.at[1], dz + C.at[2]);
    mesh(piece('chair:seat'), dark, chair, ...C.seat);
    mesh(piece('chair:back'), dark, chair, ...C.back);
    mesh(piece('chair:post'), metal, chair, ...C.post);
    this.group.add(chair);
    this.detail.push(chair);
    // the tactical map on a stand beside the desk
    const P = D.map;
    const map = matUnique('screen', { color: 0x000000, rough: 0.4, emissive: 0x2c5a6a, emissiveIntensity: 1 });
    mesh(piece('map:stand'), dark, this.group, dx + P.stand[0], P.stand[1], dz + P.stand[2]);
    const ms = mesh(piece('map:screen'), map, this.group, dx + P.screen[0], P.screen[1], dz + P.screen[2]);
    ms.rotation.y = Math.PI / 2;
    this.screens.push(ms);
    this.detail.push(mesh(piece('map:post'), metal, this.group, dx + P.post[0], P.post[1], dz + P.post[2]));
    // floodlights: a head on each pole, a light of its own (the first few)
    const L = D.lamp;
    const lampOn = std(0xfff4d8, 0.3, 0, { emissive: 0xfff1d0, emissiveIntensity: 2 }, 'plastic');
    pr.lamps.forEach((q, k) => {
      // (its pole the camp's file, props/military/lamp-pole: drawn by render/villageDrawing.js over its voxels)
      const head = mesh(piece('lamp:head'), lampOn.clone(), this.group, q[0], q[1] + L.head, q[2]);
      head.rotation.z = L.tilt * Math.sign(-q[0] || 1);
      this.lamps.push(head);
      if (k < L.lights) {
        const l = new RigPointLight(0xfff0d0, 0, 22, 1.4);
        l.position.set(q[0], q[1] + L.light, q[2]);
        this.group.add(l);
        this.lights.push(l);
      }
    });
    // the drones on their pads, from their file (vehicles/air/drone, FEAT-200: a body, four arms, four rotors, skids, its
    // status light the piece Light, its own material to switch); all under one node, so their parts merge into a mesh
    // a material (they stand still on their pads). Its file's frame on its skids' feet: 7 cm over the pad's point.
    const drones = new THREE.Group();
    const placeDrones = () => {
      const lit = new Set();
      let ledMat = null; // (the camp's own: its lights switched with its power)
      pr.pads.slice(0, pr.drones).forEach(([x, y, z], k) => {
        const M = objectModel(DRONE);
        M.group.position.set(x, y + 0.07, z);
        M.group.rotation.y = k * 0.7;
        for (const led of M.meshesOf('Light')) {
          const S = led.material.userData.matSrc;
          ledMat ??= S ? matUnique(S.kind, S.opts) : led.material.clone();
          led.material = ledMat;
          this.leds.push(led);
          lit.add(led);
        }
        drones.add(M.group);
      });
      mergeByMaterial(drones, lit);
      this.ops = undefined; // (its lights set again by the next update)
    };
    if (pr.drones && pr.pads.length) {
      if (objectFileReady(DRONE)) placeDrones();
      else this.dronesReady = wantObjectFile(DRONE).then(placeDrones).catch((e) => console.warn('drone: its file', e));
    }
    this.group.add(drones);
    this.detail.push(drones);
    // the radio mast from its file (public/library/objects/machines/comms/radio-mast, FEAT-200): its lattice to 9 m and
    // its whips (its Mast piece, on its base: the camp's voxels), its beacon (the file's red region) lit on its own
    const mast = new THREE.Group();
    mast.position.set(pr.mast[0], 0, pr.mast[2]);
    const none = new THREE.BufferGeometry();
    const lattice = mesh(none, mat('gunmetal', { color: 0xffffff, vertexColors: true, rough: 0.5, metal: 0.7 }), mast);
    this.beacon = mesh(none, std(0xff2020, 0.4, 0, { emissive: 0xff2020, emissiveIntensity: 2 }), mast);
    mast.visible = false;
    this.ready = fileModel('machines/comms/radio-mast')
      .then((m) => {
        lattice.geometry = cachedPieceGeometry(m, 'Mast', { except: ['Mast'] });
        this.beacon.geometry = cachedPieceGeometry(m, 'Mast', { only: ['Mast'] });
        mast.visible = this.level < 2;
      })
      .catch((e) => console.warn('radio mast: its file', e));
    this.group.add(mast);
    this.fine.push(mast);
    // the jammers: a case with an array of whip antennas, a light (cyan GNSS, violet radio link)
    const J = D.jammer;
    const jams = new THREE.Group();
    for (const j of pr.jammers) {
      const g = new THREE.Group();
      g.position.set(j.p[0], J.y, j.p[2]);
      for (const w of J.whips) mesh(piece(w.piece), dark, g, w.at[0], w.at[1], w.at[2]);
      const c = j.kind === 'gnss' ? 0x32d6ff : 0xb36bff;
      this.jamLeds.push(mesh(piece('jammer:led'), std(c, 0.4, 0, { emissive: c, emissiveIntensity: 2 }), g, ...J.led));
      jams.add(g);
    }
    this.group.add(jams);
    this.detail.push(jams);
    // (what stands still merged, a mesh a material in each node shown and hidden by the level of detail; the lit
    // and switched parts (screens, lamps, lights) kept: PLAN3 GK, ENG-90: the camp was ~60 draws, twice with the shadow)
    const lit = new Set([...this.screens, ...this.lamps, ...this.leds, ...this.jamLeds, this.beacon]);
    mergeByMaterial(this.group, new Set([...lit, ...this.detail, ...this.fine]));
    for (const n of [chair, mast, jams]) mergeByMaterial(n, lit);
    // (shown as its level says: its kit may come in when it is far off)
    for (const o of this.detail) o.visible = this.level < 1;
    for (const o of this.fine) if (o !== mast) o.visible = this.level < 2;
    this.update(0);
  }

  update(dt) {
    if (!this.beacon) return; // (its kit not in yet)
    this.t = (this.t ?? 0) + dt;
    const go = this.pickLevel([0, 1.5, 0], (this.pr.ring ?? 9) + 1);
    if (!go && this.ops !== undefined) return;
    const grid = this.world?.power?.[this.pr.grid];
    // (no grid worked out yet: as it starts, everything on)
    const ops = grid ? grid.ops : true;
    const lit = grid ? grid.lights && grid.night : false;
    const night = grid?.night ?? false;
    if (ops !== this.ops) {
      this.ops = ops;
      for (const s of this.screens) s.material.emissiveIntensity = ops ? 1 : 0;
      for (const l of [...this.leds, ...this.jamLeds]) l.material.emissiveIntensity = ops ? 2 : 0;
      this.beacon.material.emissiveIntensity = ops ? 2 : 0;
    }
    if (lit !== this.lit || night !== this.night) {
      this.lit = lit;
      this.night = night;
      for (const h of this.lamps) h.material.emissiveIntensity = lit ? 3 : 0;
      for (const l of this.lights) l.intensity = lit ? 40 : 0;
    }
    // the beacon blinks while it has power
    if (ops) this.beacon.material.emissiveIntensity = Math.sin(this.t * 3) > 0 ? 2.5 : 0.2;
  }
}

/** The drawing of a prop of these types (render/props.js), or null. */
export function campPowerDrawing(pr, world) {
  switch (pr.type) {
    case 'windTurbine':
      return new TurbineDrawing(pr, world);
    case 'solarPark':
      return new ParkDrawing(pr, world);
    case 'droneCamp':
      return new CampDrawing(pr, world);
    default:
      return null;
  }
}
