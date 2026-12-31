import * as THREE from 'three';
import { addCloudShadow } from './clouds.js';
import { addUnderwater } from './waterSurface.js';
import { shadeVoxel, SHADE_OUT, drawnWaterTops } from './voxels.js';
import { F_HIDDEN, F_GROUND } from '../sim/world.js';
import { MAT, MATERIALS } from '../sim/materials.js';
import { RAMPED_M } from '../sim/groundRamp.js';
import { AB } from '../sim/activity.js';
import { meshChunk, expandMesh, snapToGround, sampleMargin, SAMPLE_MARGIN_Y, GROUND_RAMP, LAID_GROUND, coarseThinCell } from './mesher.js';
import { meshPool } from './meshPool.js';
import { PBR_LAYERS, PBR_OF_MAT, PBR_BASE_LINEAR, PBR, injectPBR, pbrWant, TINT_OF_MAT } from './pbr.js';
import { canopyOf, floorLayer } from './forestFloor.js';
import { RoadIceLayer, ROAD_ICE_UNIFORMS, ROAD_ICE_HEAD, ROAD_ICE_BODY } from './roadIce.js';
import { SNOW_BED_LAYER } from './snow.js';
import { patchShader } from './shaderPatch.js';
import { occludeeBox } from './culling.js';
import { thinCode } from './thinVoxels.js';

const CHUNK = 16; // voxels a side: the unit that is meshed again when its voxels change
// (what is kept of a world left, built: WorldSurface stash)
const KEPT = ['world', 'cdim', 'chunks', 'bdim', 'batches', 'groundTop', 'floor', 'groundDone', 'ready', 'cutZ', 'shadedMode', 'sweptMode', 'lastShade', 'shadeAt'];
const BATCH = 2; // chunks a side drawn as one mesh (2×2×2: 8 chunks a draw call)
const GROUND = new Set(['soil', 'grass', 'sand', 'wetSand', 'gravel', 'cobbles', 'rock', 'waterEdge', 'moss']);
const SHARP_OF_MAT = Float32Array.from(PBR_OF_MAT, (k) => PBR_LAYERS[k].sharp);
const TINT_W = TINT_OF_MAT;
const GROUND_MAT = Uint8Array.from(PBR_OF_MAT, (k) => (GROUND.has(PBR_LAYERS[k].name) ? 1 : 0));
// the ground whose terraces of voxel steps are laid onto a smooth height field (render/mesher.js groundOf):
// earth, grass, sand, shingle; not rock (an outcrop keeps its shape) nor concrete (a kerb, a slab, a floor):
// sim/groundRamp.js, the wheels' rule as well. A terrain's paving and asphalt are concrete laid as ground
// (sim/world.js F_GROUND): their samples carry LAID_GROUND (sampleAt, gatherFineSteps), ramped as earth (FEAT-48)
const FIELD_MAT = RAMPED_M;
if (MATERIALS.length > LAID_GROUND) throw new Error('worldSurface: more materials than LAID_GROUND leaves room for');
const L_CONCRETE = PBR.concrete, L_ASPHALT = PBR.asphalt, L_PAVING = PBR.paving, L_SOIL = PBR.soil, L_GRASS = PBR.grass, L_GRAVEL = PBR.gravel, L_PLASTER = PBR.plaster;

/**
 * The layer of a surface by what it is laid as (the streets have no materials of their
 * own: library/models/cityStreets.json lays its carriageways and pavements as concrete, by colour): dark
 * (a road, a car park): asphalt; pale and warm, lying flat at the street's level (a pavement, a
 * platform, a forecourt): paving slabs; else concrete (walls, slabs, roofs). Soil coloured green
 * (the city's lawns in its blocks) as grass. layer: the material's own; tint: the voxel's colour
 * (0..255), up: the surface's normal's y, above: metres over the ground under it. A flat roof
 * (lying flat 2.5 m or more over the ground) is ballast gravel, not asphalt or concrete.
 */
export function streetLayer(layer, r, g, b, up, above) {
  if (layer === L_SOIL) return g > r * 1.08 && g > b * 1.35 ? L_GRASS : L_SOIL;
  // (a flat roof's felt, plastic drawn as plaster: dark, lying flat, high up)
  if (layer === L_PLASTER) return up > 0.7 && above > 2.5 && r + g + b < 0.5 * 765 ? L_GRAVEL : L_PLASTER;
  if (layer !== L_CONCRETE) return layer;
  if (up > 0.7 && above > 2.5) return L_GRAVEL;
  const lum = (0.3 * r + 0.59 * g + 0.11 * b) / 255;
  if (lum < 0.3) return L_ASPHALT;
  if (up > 0.7 && above < 1.6 && b < r * 0.95 && lum < 0.75) return L_PAVING;
  // (mid grey laid flat on the ground itself: a yard, an apron (the port's terminal): laid in slabs,
  // not poured; a building's slab or floor, paler and up off the ground, stays concrete)
  if (up > 0.7 && above < 0.3 && lum < 0.5) return L_PAVING;
  return L_CONCRETE;
}

/** The layers of a world's finishes (sim/world.js finishNames), in order; a name not a layer: null. */
export function finishLayers(w) {
  return (w.finishNames ?? []).map((n) => PBR[n] ?? null);
}

const L_SAND = PBR.sand, L_WETSAND = PBR.wetSand;
/**
 * The shore's bands (m over the still sea): the sand always under water (under: the wet sand's layer),
 * the swash's reach (wet: the sand drawn wet up to it, its line ragged by `ragged` either way and
 * fading into the dry over `soft`, render/waterSurface.js addUnderwater wet; tint: wet sand's colour
 * over dry's, the wetSand layer's over the sand's), and the dry sand's top (dry: sand above the wet
 * where it was grass or earth).
 */
export const SHORE = { under: -0.45, wet: 0.3, ragged: 0.07, soft: 0.1, dry: 0.65, tint: [0.67, 0.64, 0.64] };
/**
 * The ground at the sea's edge: the wet sand's layer under the water (below SHORE.under), sand from
 * there up to SHORE.dry where it was grass or earth (a beach, not turf to the water), drawn wet up to
 * the swash's reach in the shader (a ragged, soft line: by vertex layers it was a hard edge along a
 * contour of the slope). lay: per vertex its layer (changed in place); pos: the vertices' positions
 * (y in the sea's frame); level: the still sea.
 */
export function shoreLayers(lay, pos, nv, level) {
  for (let v = 0; v < nv; v++) {
    const L = lay[v];
    if (L !== L_SAND && L !== L_GRASS && L !== L_SOIL && L !== L_GRAVEL) continue;
    const d = pos[v * 3 + 1] - level;
    if (d < SHORE.under) lay[v] = L === L_GRAVEL ? L_GRAVEL : L_WETSAND;
    else if (d < SHORE.dry && L !== L_GRAVEL) lay[v] = L_SAND;
  }
}

/**
 * The voxel world drawn as smooth, textured surfaces (Graphics › World surface: smooth). The
 * simulation keeps its voxels; this draws over them:
 *
 *  - a mesh of the solids' surface per 16³ chunk (render/mesher.js: smooth where the material is
 *    soil, sand, rock; corners and ridges kept where it is masonry, timber, a roof), the chunks
 *    drawn 8 at a time (one draw call per 32³ voxels);
 *  - textured by the material library (render/pbr.js): each triangle's corners carry their
 *    voxels' layers, blended across it by height;
 *  - the simulation's state on top, per vertex from the voxels round it (render/voxels.js
 *    shadeVoxel): the colour (paint, scorching, soot, wet, foam) as a multiplier of the texture's,
 *    char (the char texture over it), wetness (the sheen, water in the hollows) and the glow of
 *    hot material; the thermal view as it is;
 *  - a chunk is meshed again only when its voxels change (burnt away, broken, built): by its
 *    occupancy hash, nearest the camera first, within a budget of ms a frame; the rest wait;
 *  - far chunks meshed at half the resolution (lodNear metres: farther than that), overlapping
 *    their neighbours by a coarse voxel so no crack shows between the two.
 *
 * Same interface as the voxel view's other surfaces (render/view.js): setWorld, setVisible,
 * update(time, camera), invalidate, pick(raycaster), mode ('realistic' | 'thermal'), cut.
 */
/** The surfaces made (surfIdsStats reads their batches). */
const SURFACES = new Set();
/**
 * What the surfaces' batches carry, read on the CPU (WP-GPUWORLD3, the WebGPU quay: is its layer index or its vertex
 * colour what the GPU is given?): per layer by its triangles' first corner (aPbrIds.x): the triangles, the vertex colour's
 * mean and least (the 'color' attribute: what three multiplies the albedo by), and the indices out of range (bad: under 0,
 * at or over the layers' count, not a whole number). In the console: `(await import('/src/render/worldSurface.js')).surfIdsStats()`.
 * near [x, y, z] (world metres) and r: only triangles whose first corner is within r of it (the quay: a point on it).
 */
export function surfIdsStats(near = null, r = 6) {
  const by = new Map();
  let bad = 0, tris = 0;
  const badIds = [];
  for (const s of SURFACES)
    for (const b of s.batches ?? []) {
      const g = b.mesh?.geometry;
      const ids = g?.attributes.aPbrIds?.array, col = g?.attributes.color?.array, pos = g?.attributes.position?.array;
      if (!ids || !col || !pos) continue;
      b.mesh.updateWorldMatrix(true, false);
      const M = b.mesh.matrixWorld.elements;
      for (let v = 0; v + 2 < ids.length / 3; v += 3) {
        if (near) {
          const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
          const wx = M[0] * x + M[4] * y + M[8] * z + M[12], wy = M[1] * x + M[5] * y + M[9] * z + M[13], wz = M[2] * x + M[6] * y + M[10] * z + M[14];
          if ((wx - near[0]) ** 2 + (wy - near[1]) ** 2 + (wz - near[2]) ** 2 > r * r) continue;
        }
        tris++;
        const k = ids[v * 3];
        if (!(k >= 0 && k < PBR_LAYERS.length && Number.isInteger(k))) {
          bad++;
          if (badIds.length < 16) badIds.push(k);
          continue;
        }
        let e = by.get(k);
        if (!e) by.set(k, (e = { layer: PBR_LAYERS[k].name, k, tris: 0, vc: [0, 0, 0], vcMin: 9 }));
        e.tris++;
        for (let c = 0; c < 3; c++) {
          const x = (col[v * 3 + c] + col[v * 3 + 3 + c] + col[v * 3 + 6 + c]) / 3;
          e.vc[c] += x;
          e.vcMin = Math.min(e.vcMin, x);
        }
      }
    }
  const layers = [...by.values()].sort((a, b) => b.tris - a.tris).map((e) => ({ ...e, vc: e.vc.map((x) => +(x / e.tris).toFixed(3)), vcMin: +e.vcMin.toFixed(3) }));
  return { tris, bad, badIds, layers };
}

export class WorldSurface {
  constructor(parent) {
    SURFACES.add(this);
    this.group = new THREE.Group();
    this.group.name = 'worldSurface';
    parent.add(this.group);
    this.uniforms = { uPbrOn: { value: 1 }, ...ROAD_ICE_UNIFORMS() };
    // the road's water, black ice and frost (sim/roadIce.js) over its surface (render/roadIce.js)
    this.roadIce = new RoadIceLayer(this.uniforms);
    this.roadIceQ = 2; // (quality presets: roadIce)
    pbrWant('char');
    this.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
    // (the WebGPU path's port reads the surface's uniforms from here: render/tslMaterials.js; not enumerable, nothing else sees it)
    Object.defineProperty(this.material.userData, 'surfaceU', { value: this.uniforms });
    patchShader(this.material, 'worldSurface:116', (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 aGlow;\nvarying vec3 vGlow;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vGlow;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + GLOW_CRUST_GLSL);
      injectPBR(shader, 'voxel', 'world', false, { head: ROAD_ICE_HEAD, body: ROAD_ICE_BODY });
      addCloudShadow(shader);
      // (and the shore at the sea's edge: the swash, the ripple marks on its sand)
      addUnderwater(shader, 'vPbrP', { voxels: true, shore: `(abs(vPbrIds.x - ${L_SAND}.0) < 0.5 || abs(vPbrIds.x - ${L_WETSAND}.0) < 0.5)`, wet: { sand: `abs(vPbrIds.x - ${L_SAND}.0) < 0.5`, top: SHORE.wet, ragged: SHORE.ragged, soft: SHORE.soft, tint: SHORE.tint } });
    });
    this.material.customProgramCacheKey = () => 'worldSurface6';
    this.mode = 'realistic';
    this.cut = 1;
    this.showGround = true;
    this.visible = false;
    this.group.visible = false;
    this.budgetMs = 6; // meshing a frame (quality presets: render/quality.js)
    this.lodNear = 60; // metres: farther chunks meshed coarser
    this.keep = 0; // worlds left kept built, hidden (stash; quality presets: keepPlaces)
    this.ramp = GROUND_RAMP; // columns a gentle slope's terraces are looked along for their edges (render/mesher.js; quality presets: groundRamp)
    this.lastShade = -1;
    // shading a frame (ms): with every block awake (rain on all of it) the whole surface was shaded
    // again every 60 ms in one frame; now a sweep goes on over frames within this, where it left off
    this.shadeMs = 3;
    this.shadeAt = 0;
    this.frozen = false; // (a frozen world's surface: shaded all over once, then only what is meshed again)
    this.stats = { meshed: 0, meshMs: 0, tris: 0, batches: 0 };
    // water seen through (render/view.js setWaterReflections): the water open to the sky left out of
    // the surface, its bed and banks drawn under render/waterSurface.js's sheet, as render/voxels.js
    // does (drawn, the pond was an opaque glossy blob under the sheet: what the refraction showed for
    // its bed, hard faceted shards where its rounded top met the bank, and its sides over the bank)
    this.seeThroughWater = false;
    this.wTop = null;
    this.wKey = null;
  }

  /**
   * Per column the lowest layer of the water open to the sky left out (render/voxels.js drawnWaterTops: all of it seen
   * through, else a lined path's alone), or null; kept until the voxels, the ice or the seeing through change.
   */
  waterTop() {
    const w = this.world;
    if (!(this.seeThroughWater || w?.waterApart) || !w?.colTop) return null;
    // (asked for every sample at a chunk's border: two numbers compared, no key built)
    const g = w.geomVersion, iv = w.ice?.version ?? -1;
    if (this.wKey !== w || this.wGeom !== g || this.wIce !== iv || this.wSee !== this.seeThroughWater) {
      this.wKey = w;
      this.wGeom = g;
      this.wIce = iv;
      this.wSee = this.seeThroughWater;
      this.wTop = drawnWaterTops(w, this.seeThroughWater);
    }
    return this.wTop;
  }

  setWorld(world) {
    this.hashQ = null; // (the hashing of the world left's chunks, part done: findDirty)
    this.passTop = Math.max(this.passTop ?? 0, this.pass ?? 0); // (the memo's passes counted on across worlds: memo)
    this.wKey = null; // (the water's tops found again for this world)
    // (the place left kept built, hidden, while `keep` allows: back to it, its meshes are shown
    // again and only the chunks whose voxels changed meshed again; a jump back to the docks from the
    // sea rebuilt the whole surface)
    const back = this.kept?.get(world);
    if (back) this.kept.delete(world);
    // (the same place built again by an edit, main.js load: world.rebuildOf the world it replaces; its
    // chunks' meshes kept where their voxels are the same, the rest meshed again with the old mesh shown
    // till then: a group placed in the dunes drew the beach's voxel cubes for 20 s, PLAN3 GB)
    const old = this.world;
    if (!back && old && old !== world && world.rebuildOf === old && this.chunks?.some((c) => c.built) && sameFrame(old, world)) {
      this.gen = (this.gen ?? 0) + 1;
      this.trimKept();
      return this.carry(old, world);
    }
    if (this.world && this.world !== world && this.keep > 0) this.stash();
    else for (const b of this.batches ?? []) this.disposeBatch(b);
    this.trimKept();
    this.gen = (this.gen ?? 0) + 1; // (what workers send back for an older world is dropped)
    if (back) return this.restore(world, back);
    this.world = world;
    this.landed = [];
    const C = CHUNK;
    this.cdim = [Math.ceil(world.nx / C), Math.ceil(world.ny / C), Math.ceil(world.nz / C)];
    const [cx, cy, cz] = this.cdim;
    this.chunks = [];
    for (let z = 0; z < cz; z++) for (let y = 0; y < cy; y++) for (let x = 0; x < cx; x++) this.chunks.push({ x, y, z, hash: -1, lod: 0, data: null, dirty: true, built: false });
    const bd = [Math.ceil(cx / BATCH), Math.ceil(cy / BATCH), Math.ceil(cz / BATCH)];
    this.bdim = bd;
    this.batches = [];
    for (let z = 0; z < bd[2]; z++) for (let y = 0; y < bd[1]; y++) for (let x = 0; x < bd[0]; x++) this.batches.push({ x, y, z, chunks: [], mesh: null, dirty: false });
    for (const ch of this.chunks) {
      const b = this.batches[((ch.x / BATCH) | 0) + bd[0] * (((ch.y / BATCH) | 0) + bd[1] * ((ch.z / BATCH) | 0))];
      b.chunks.push(ch);
      ch.batch = b;
    }
    // the ground's top per column (for the darkening near it), and the shading's per-voxel memo
    this.groundTop = new Int16Array(world.nx * world.nz).fill(-1);
    // the crowns over the ground (render/forestFloor.js: the litter under them), if it has trees
    const canopy = canopyOf(world);
    this.floor = canopy.any ? canopy : null;
    this.groundDone = new Uint8Array(world.nx * world.nz);
    this.memo(world.N);
    this.version = -1;
    this.forceAll = true;
    this.ready = false; // (every chunk meshed once: the view shows the cubes till then)
  }

  /**
   * The world `old` built again as `world` (an edit; the same size and frame: sameFrame): its chunks and
   * batches kept, drawn as they are; the chunks near a column whose voxels changed (changedColumns: their
   * material, hidden, colour, finish, or the crowns' cover over them) marked to mesh again, each batch's
   * old mesh shown till all its chunks are back (buildBatch); every batch shaded again from the new world;
   * the chunks' hashes swept against it after (findDirty: anything else that changed). `ready` as it was:
   * no voxel cubes for what had a mesh.
   */
  carry(old, world) {
    const t0 = performance.now();
    // (what was out at a worker or landed for the old world: meshed again)
    for (const ch of this.chunks)
      if (ch.inFlight) {
        ch.inFlight = 0;
        ch.dirty = true;
      }
    for (const { ch } of this.landed ?? []) ch.dirty = true;
    if (this.gathering) this.gathering.ch.dirty = true;
    this.gathering = null;
    this.landed = [];
    this.world = world;
    const canopy = canopyOf(world);
    const floor = canopy.any ? canopy : null;
    const col = changedColumns(old, world, this.floor, floor);
    this.floor = floor;
    const n = col ? markChunks(this.chunks, col, world.nx, world.nz, CHUNK) : this.chunks.length;
    if (!col) for (const ch of this.chunks) ch.dirty = true;
    for (const ch of this.chunks) if (ch.dirty) ch.hash = -1;
    for (const b of this.batches) b.shaded = false;
    this.memo(world.N);
    this.version = -1;
    this.lastHash = -1e9;
    this.forceAll = false;
    this.carried = { chunks: this.chunks.length, changed: n, ms: Math.round(performance.now() - t0) };
  }

  /**
   * The world now drawn put aside, built: its chunks and batches (their meshes out of the group),
   * its ground's tops; the shading's per-voxel memo let go (made again when it comes back). At
   * most `keep` worlds kept, the oldest's meshes freed.
   */
  stash() {
    const st = {};
    for (const k of KEPT) st[k] = this[k];
    for (const b of this.batches) if (b.mesh) this.group.remove(b.mesh);
    // (a chunk out at a worker: meshed again when it comes back)
    for (const ch of this.chunks)
      if (ch.inFlight) {
        ch.inFlight = 0;
        ch.dirty = true;
      }
    for (const { ch } of this.landed ?? []) ch.dirty = true;
    this.kept ??= new Map();
    this.kept.delete(this.world);
    this.kept.set(this.world, st);
    this.batches = [];
    this.stamp = this.vcol = this.vglow = this.vmisc = null;
  }

  /**
   * The shading's per-voxel memo for a world of N voxels: the last world's arrays kept and used again when big
   * enough (made and cleared anew it was ~50 MB in the frame of a crossing into the Port city's harbour, and the
   * collection after it: PLAN3 FU); its pass counted on, never back to 1, so what another world left in it is stale.
   */
  memo(N) {
    const M = (WorldSurface.memoBufs ??= new WeakMap()).get(this) ?? {};
    if (!M.stamp || M.stamp.length < N) {
      M.stamp = new Int32Array(N);
      M.vcol = new Float32Array(N * 3);
      M.vglow = new Float32Array(N * 3);
      M.vmisc = new Float32Array(N * 2);
      WorldSurface.memoBufs.set(this, M);
    }
    this.stamp = M.stamp;
    this.vcol = M.vcol;
    this.vglow = M.vglow;
    this.vmisc = M.vmisc;
    this.pass = (this.passTop ?? 0) + 1;
  }

  /** At most `keep` worlds kept (the tier may have dropped it: none on the lowest), the oldest's meshes freed. */
  trimKept() {
    while (this.kept?.size > (this.keep ?? 0)) {
      const [w, old] = this.kept.entries().next().value;
      for (const b of old.batches) if (b.mesh) b.mesh.geometry.dispose();
      this.kept.delete(w);
    }
  }

  /**
   * Another surface's built world taken as one kept (render/scenery.js: the area beside drawn in full; PLAN3 FS):
   * walking into it, setWorld(its world) shows its meshes at once (restore) instead of meshing it all again, its
   * batches drawn with this one's material and casting shadows. The other is left empty. Whether it was taken.
   */
  adopt(o) {
    if (!o?.world || !o.ready || o === this || o.world === this.world) return false;
    const st = {};
    for (const k of KEPT) st[k] = o[k];
    for (const b of o.batches ?? [])
      if (b.mesh) {
        o.group.remove(b.mesh);
        b.mesh.material = this.material;
        b.mesh.castShadow = true;
        b.mesh.receiveShadow = true;
      }
    o.batches = [];
    o.chunks = [];
    o.world = null;
    o.ready = false;
    this.kept ??= new Map();
    this.kept.delete(st.world);
    this.kept.set(st.world, st);
    this.adopted = (this.adopted ?? 0) + 1;
    return true;
  }

  /** Back to a world kept (stash): its meshes shown again, only what changed meanwhile meshed again. */
  restore(world, st) {
    Object.assign(this, st);
    this.landed = [];
    // (drawn with this one's material: a world kept by the view's surface and taken by the scenery's is drawn with
    // the scenery's, which may be cut round the place you are in: render/scenery.js setCut)
    for (const b of this.batches)
      if (b.mesh) {
        b.mesh.material = this.material;
        this.group.add(b.mesh);
      }
    this.memo(world.N);
    // (each chunk's hash against its voxels now: findDirty marks the ones that changed)
    this.version = -1;
    this.lastHash = -1e9;
    this.forceAll = false;
    this.restored = (this.restored ?? 0) + 1;
  }

  setVisible(v) {
    this.visible = v;
    this.group.visible = v;
    if (v) this.forceAll = true;
  }

  invalidate() {
    this.forceAll = true;
  }

  /** Whether land lies round the box (render/view.js layGround: the edge ground): its ground carried on past the sides (sampleAt). */
  setLandAround(on) {
    on = !!on;
    if (on === !!this.landAround) return;
    this.landAround = on;
    this.invalidate();
  }

  /**
   * The voxels changed only in the world's columns [x0, x1] × [z0, z1] since geomVersion was `seen`
   * (a terrain laid again where a brush touched it, world/gen/terrain/terrainRebuild.js): the chunks round them
   * marked to mesh again, and the whole world not hashed for it. If anything else changed since
   * (the version this had was not `seen`), the usual sweep does it.
   */
  markColumns([x0, z0, x1, z1], seen) {
    const w = this.world;
    if (!w || !this.chunks || this.forceAll) return;
    const C = CHUNK;
    for (const ch of this.chunks) {
      if (ch.x * C - 6 > x1 || ch.x * C + C + 5 < x0 || ch.z * C - 6 > z1 || ch.z * C + C + 5 < z0) continue;
      ch.hash = this.chunkHash(ch);
      ch.dirty = true;
    }
    if (this.version === seen) this.version = w.geomVersion;
  }

  disposeBatch(b) {
    if (!b.mesh) return;
    this.group.remove(b.mesh);
    b.mesh.geometry.dispose();
    b.mesh = null;
  }

  /** Voxel (x, y, z)'s slab as the surface draws it (render/thinVoxels.js thinCode: 0 a whole cube, or outside). */
  thinAt(x, y, z) {
    const w = this.world;
    if (x < 0 || y < 1 || z < 0 || x >= w.nx || y >= w.ny || z >= w.nz) return 0;
    const i = x + w.nx * (y + w.ny * z);
    return w.dens && w.dens[i] < 1 ? thinCode(w, i) : 0;
  }

  /** Coarse sample (X, Y, Z)'s slab: its 2³ fine samples' as one (render/mesher.js coarseThinCell; 0 a whole cube). */
  coarseThinAt(X, Y, Z) {
    const at = (k) => [2 * X + (k & 1), 2 * Y + ((k >> 1) & 1), 2 * Z + ((k >> 2) & 1)];
    return coarseThinCell((k) => this.sampleAt(...at(k)) !== 0, (k) => this.thinAt(...at(k)));
  }

  /** The material id at voxel (x, y, z) as the surface sees it (0: empty). */
  sampleAt(x, y, z) {
    const w = this.world;
    // (past the box's sides with land round it, render/edgeGround.js: its edge column's ground carried on, so the surface
    // runs out level under the land's ring; read as empty, the ground was rounded off a voxel in from the edge and a thin
    // ground (one voxel of soil) showed the sky through the gap under the ring, the box a sunken plot: WP-PARKS4)
    if (this.landAround && (x < 0 || z < 0 || x >= w.nx || z >= w.nz) && (this.cutZ ?? w.nz) >= w.nz && y < w.ny) {
      const m = this.sampleAt(Math.max(0, Math.min(w.nx - 1, x)), y, Math.max(0, Math.min(w.nz - 1, z)));
      return m && (m & LAID_GROUND || GROUND_MAT[m]) ? m : 0;
    }
    if (y < 0) return x >= 0 && z >= 0 && x < w.nx && z < w.nz && this.showGround ? w.mat[x + w.nx * w.ny * z] || 0 : 0;
    if (x < 0 || z < 0 || x >= w.nx || z >= w.nz || y >= w.ny || z >= this.cutZ) return 0;
    if (y === 0 && !this.showGround) return 0;
    const i = x + w.nx * (y + w.ny * z);
    const m = w.mat[i];
    if (m === MAT.water && y >= (this.waterTop()?.[x + w.nx * z] ?? w.ny)) return 0;
    return m && !(w.flags[i] & F_HIDDEN) && !w.drawnApart?.[i] ? (w.flags[i] & F_GROUND ? m | LAID_GROUND : m) : 0;
  }

  /**
   * Occupancy hash of what a chunk's mesh depends on (its voxels and a margin round them). Not its detail
   * (lod): a change of that marks the chunk itself (findDirty); in the hash, every chunk whose detail had
   * changed since it was last hashed (the far ones, coarse after the first meshing) was meshed again at
   * the next change of the world's shape anywhere: ~75 of the dunes' chunks, for tens of seconds, PLAN3 GB.
   */
  chunkHash(ch) {
    const C = CHUNK;
    const w = this.world;
    const { nx, ny, nz, mat, flags } = w;
    let hsh = (2166136261 ^ this.cutZ) >>> 0;
    const top = this.waterTop(), water = MAT.water;
    // (voxels drawn apart by a mesh of their own, the render's alone: a water path's lining, render/pathLinings.js)
    const apart = w.drawnApart;
    const xa = Math.max(0, ch.x * C - 5), xb = Math.min(nx - 1, ch.x * C + C + 5);
    const ya = Math.max(0, ch.y * C - 5), yb = Math.min(ny - 1, ch.y * C + C + 5);
    const za = Math.max(0, ch.z * C - 5), zb = Math.min(nz - 1, Math.min(this.cutZ - 1, ch.z * C + C + 5));
    for (let z = za; z <= zb; z++)
      for (let y = ya; y <= yb; y++) {
        let i = xa + nx * (y + ny * z);
        for (let x = xa; x <= xb; x++, i++) {
          const m = mat[i] && !(flags[i] & F_HIDDEN) && !(apart && apart[i]) && !(mat[i] === water && top && y >= top[x + nx * z]) ? mat[i] : 0;
          hsh = Math.imul(hsh ^ m, 16777619);
        }
      }
    return hsh >>> 0;
  }

  update(time, camera) {
    const w = this.world;
    if (!w || !this.visible) return;
    const now = performance.now();
    const cutZ = this.cut >= 1 ? w.nz : Math.max(1, Math.round(this.cut * w.nz));
    if (cutZ !== this.cutZ) this.forceAll = true;
    this.cutZ = cutZ;
    this.time = time;
    // the camera in the world's frame (for the order of meshing and the far chunks' detail)
    const cam = camera ? this.group.worldToLocal((this._cam ??= new THREE.Vector3()).copy(camera.position)) : null;
    if (this.forceAll || this.version !== w.geomVersion || cam) this.findDirty(cam, now);
    this.remesh(cam);
    this.roadIce.update(w, this.mode === 'realistic' ? this.roadIceQ : 0, this.group, now);
    if (this.shadeNew) {
      this.shadeNew = false;
      this.shade(time, true);
    }
    // (frozen: a place you are not in, render/scenery.js: nothing in it changes, so once all of it has
    // been shaded in this mode only what is meshed again is; the sweep went on every 60 ms for nothing)
    const settled = this.frozen && this.sweptMode === this.mode && !this.shadeAll && this.shadeAt === 0;
    if (!settled && (this.shadeAt > 0 || now - this.lastShade > 60 || this.shadeAll)) {
      if (this.shade(time)) {
        this.lastShade = now;
        this.sweptMode = this.mode;
      }
    }
  }

  /** Mark the chunks whose voxels changed (or whose detail should, by the camera's distance). */
  findDirty(cam, now) {
    const w = this.world;
    const C = CHUNK * w.h;
    // (the chunks' hashes against the voxels: once the surface is whole, a share of them a frame (hashMs), the
    // rest on the next frames; all of them in one frame was a long one after a crossing (a world kept and
    // shown again: every chunk of the harbour hashed at once) and whenever the world's shape changed: PLAN3 FU)
    const start = !this.hashQ && (this.forceAll || (this.version !== w.geomVersion && now - (this.lastHash ?? -1e9) > 200));
    if (start) {
      this.hashQ = { i: 0, force: this.forceAll, v: w.geomVersion };
      this.forceAll = false;
    }
    const Q = this.hashQ;
    const t0 = performance.now();
    const hashMs = this.ready ? this.hashMs ?? 3 : Infinity;
    for (const ch of this.chunks) {
      if (cam) {
        const dx = Math.max(0, Math.abs(cam.x - (ch.x + 0.5) * C) - C / 2);
        const dy = Math.max(0, Math.abs(cam.y - (ch.y + 0.5) * C) - C / 2);
        const dz = Math.max(0, Math.abs(cam.z - (ch.z + 0.5) * C) - C / 2);
        ch.dist = Math.hypot(dx, dy, dz);
        // (a little either way before it changes: no flicker back and forth)
        const want = ch.dist > this.lodNear * (ch.lod ? 0.85 : 1.15) ? 1 : 0;
        if (want !== ch.lod && ch.built) {
          ch.lod = want;
          ch.dirty = true;
        }
      }
    }
    if (!Q) return;
    const N = this.chunks.length;
    while (Q.i < N) {
      const ch = this.chunks[Q.i++];
      const hh = this.chunkHash(ch);
      if (Q.force || hh !== ch.hash) {
        ch.hash = hh;
        ch.dirty = true;
      }
      if (performance.now() - t0 > hashMs) break;
    }
    if (Q.i < N) return;
    this.hashQ = null;
    this.version = Q.v;
    this.lastHash = now;
  }

  /** Mesh the dirty chunks, nearest first, within the budget; then rebuild their batches. */
  remesh(cam) {
    // (in the background where there are workers, render/meshPool.js: the meshing off the main thread)
    if (this.pool === undefined) this.pool = meshPool();
    // (till its workers have loaded, and if they fail, here)
    const P = this.pool;
    if (P && !P.failed && (P.ready ?? true)) return this.remeshAsync(cam);
    // (what came back before the workers failed: meshed again here)
    if (this.landed?.length) {
      for (const { ch } of this.landed) ch.dirty = true;
      this.landed = [];
    }
    const dirty = this.chunks.filter((c) => c.dirty);
    if (!dirty.length) return;
    if (cam) dirty.sort((a, b) => a.dist - b.dist);
    const t0 = performance.now();
    // (until it is whole the cubes are drawn: a bigger share of the frame for it then; the great
    // forest's frames take a few hundred ms on an integrated GPU at first, so 40 ms of each left its
    // cubes on the screen for minutes)
    const budget = this.ready ? this.budgetMs : this.firstBudgetMs ?? 120;
    for (const ch of dirty) {
      this.buildChunk(ch);
      ch.dirty = false;
      ch.built = true;
      ch.batch.dirty = true;
      if (performance.now() - t0 > budget) break;
    }
    this.stats.meshMs = performance.now() - t0;
    for (const b of this.batches) if (b.dirty && !b.chunks.some((c) => c.dirty)) this.buildBatch(b);
    // (the batches just built shaded at once, the rest as they were: a chunk meshed again had
    // every batch of the surface shaded again with it, a third of the great forest's frame)
    this.shadeNew = true;
    if (!this.ready && this.chunks.every((c) => c.built)) this.ready = true;
  }

  /**
   * remesh with the meshing in workers (render/meshPool.js): the dirty chunks, nearest first, sent
   * off as their samples (as many as the pool takes at once); what came back since the last frame
   * finished here (layers, the forest floor, the streets: a fraction of the meshing), and the
   * batches whose chunks are all in rebuilt. A chunk changed again while its mesh was out is sent
   * again once it is back (what came back for an older request is dropped).
   */
  remeshAsync(cam) {
    const pool = this.pool;
    const gen = this.gen;
    const dirty = this.chunks.filter((c) => c.dirty && !c.inFlight);
    if ((dirty.length || this.gathering) && pool.free > 0) {
      if (cam) dirty.sort((a, b) => a.dist - b.dist);
      // (a job's samples are gathered here, on the page's thread: once the surface is whole (and in a
      // place built in the background from the start, firstSendMs) within the meshing's budget a
      // frame, a job gathered over as many frames as it takes (chunkJobSteps: a chunk's samples and
      // their margin for the ramps are ~170 000 voxels, ~800 000 for a coarse one, 20-30 ms on the
      // laptop). Whole jobs, as many as the pool had free workers, were a fifth of the burning great
      // forest's frame. A scene's first meshing, behind the loading screen: as many as the pool takes.)
      const tSend = performance.now();
      // (not behind the loading screen (inPlay: render/view.js): a surface not whole yet after a crossing, its area not
      // made ahead in time, gathered within playSendMs a frame, not as many whole jobs as the pool takes: 200-370 ms
      // frames on the Port city; PLAN3 GL, ENG-121)
      const sendMs = this.ready ? this.budgetMs : this.firstSendMs ?? (this.inPlay ? this.playSendMs ?? 12 : Infinity);
      if (Number.isFinite(sendMs)) {
        let G = this.gathering;
        if (G && G.gen !== gen) G = this.gathering = null;
        for (let k = 0; pool.free > 0; k++) {
          if (!G) {
            const ch = dirty.find((c) => !c.inFlight);
            if (!ch || (k && performance.now() - tSend > sendMs)) break;
            const token = (this.jobSeq = (this.jobSeq ?? 0) + 1);
            ch.inFlight = token;
            ch.sentAt = performance.now();
            ch.dirty = false;
            G = this.gathering = { ch, token, gen, it: this.chunkJobSteps(ch) };
          }
          let r;
          do r = G.it.next();
          while (!r.done && performance.now() - tSend <= sendMs);
          if (!r.done) break; // (on next frame)
          this.gathering = null;
          this.sendJob(G.ch, G.token, r.value, gen);
          G = null;
        }
      } else
        for (const ch of dirty) {
          if (pool.free <= 0) break;
          const token = (this.jobSeq = (this.jobSeq ?? 0) + 1);
          ch.inFlight = token;
          ch.sentAt = performance.now();
          ch.dirty = false;
          this.sendJob(ch, token, this.chunkJob(ch), gen);
        }
    }
    // (a worker that has not answered in half a minute: given up, meshed here from now on)
    if (pool.fail && this.chunks.some((c) => c.inFlight && performance.now() - c.sentAt > 30000)) pool.fail('a chunk not meshed in 30 s');
    this.finishLanded(cam);
  }

  /** A chunk's job (chunkJob's) to the pool; what comes back lands in this.landed (an older world's, or for an older request: dropped). */
  sendJob(ch, token, job, gen) {
    const pool = this.pool;
    pool.run(job).then(
      (res) => {
        if (this.gen !== gen || ch.inFlight !== token) return;
        ch.inFlight = 0;
        (this.landed ??= []).push({ ch, res, step: job.step });
      },
      () => {
        // (the pool gave up: this chunk, and from now on all of them, meshed here)
        if (this.gen !== gen || ch.inFlight !== token) return;
        ch.inFlight = 0;
        ch.dirty = true;
      },
    );
  }

  /** What came back from the workers since the last frame finished here, and the batches whose chunks are all in rebuilt. */
  finishLanded(cam) {
    // (till it is whole the cubes are drawn: the main thread helps with the nearest of the rest
    // within assistMs a frame)
    let assisted = false;
    const assist = this.ready ? 0 : Math.min(this.firstBudgetMs ?? 120, this.assistMs ?? 30);
    if (assist > 0) {
      const t0 = performance.now();
      const rest = this.chunks.filter((c) => c.dirty && !c.inFlight);
      if (cam) rest.sort((a, b) => a.dist - b.dist);
      for (const ch of rest) {
        if (performance.now() - t0 > assist) break;
        this.buildChunk(ch);
        ch.dirty = false;
        ch.built = true;
        ch.batch.dirty = true;
        assisted = true;
      }
    }
    const landed = this.landed;
    if (!landed?.length && !assisted) return;
    this.landed = [];
    const t0 = performance.now();
    for (const { ch, res, step } of landed) {
      this.finishChunk(ch, res ? res.m : null, res ? res.e : null, step);
      ch.built = true;
      ch.batch.dirty = true;
    }
    this.stats.meshMs = performance.now() - t0;
    for (const b of this.batches) if (b.dirty && !b.chunks.some((c) => c.dirty || c.inFlight)) this.buildBatch(b);
    this.shadeNew = true;
    if (!this.ready && this.chunks.every((c) => c.built)) this.ready = true;
  }

  /** What a worker needs to mesh a chunk (render/mesher.js meshFromSamples): its samples and a margin round them. */
  chunkJob(ch) {
    const it = this.chunkJobSteps(ch);
    let r;
    do r = it.next();
    while (!r.done);
    return r.value;
  }

  /** chunkJob in steps (a generator: a slab of its samples a step), its job the value it returns. */
  *chunkJobSteps(ch) {
    const { sample, box, s } = this.chunkSampler(ch);
    const w = this.world;
    const E = sampleMargin(this.ramp), EY = SAMPLE_MARGIN_Y;
    const o = [box[0] - E, box[1] - EY, box[2] - E];
    const n = [box[3] - box[0] + 2 * E + 1, box[4] - box[1] + 2 * EY + 1, box[5] - box[2] + 2 * E + 1];
    if (s === 1) {
      const data = new w.mat.constructor(n[0] * n[1] * n[2]);
      // (its thin samples, a sheet drawn at its thickness: render/thinVoxels.js thinCode; WP-STUDS2)
      // (16 bits: a stud wall's two skins in one cell a span code, render/mesher.js THIN_SPAN; WP-STUDS4)
      const thin = new Uint16Array(data.length);
      yield* this.gatherFineSteps(data, o, n, thin);
      return { box, step: s, h: w.h, sub: { o, n, data, thin }, sharp: SHARP_OF_MAT, field: FIELD_MAT, ramp: this.ramp };
    }
    // (coarse: the fine voxels under it gathered, row by row, and sent as they are; each coarse sample
    // chunkSampler's, the topmost solid of its 2³, made where it is meshed: render/mesher.js
    // coarseSamples, in the worker, not here: a third of a coarse chunk's time on the page's thread, PLAN3 FU)
    void sample;
    const fo = [2 * o[0], 2 * o[1], 2 * o[2]], fn = [2 * n[0], 2 * n[1], 2 * n[2]];
    const fine = new w.mat.constructor(fn[0] * fn[1] * fn[2]);
    // (and the fine samples' slabs, made one per coarse sample in the worker: render/mesher.js coarseThin; WP-STUDS3)
    const thin = w.dens ? new Uint16Array(fine.length) : null;
    const nThin = yield* this.gatherFineSteps(fine, fo, fn, thin);
    return { box, step: s, h: w.h, sub: { o, n, data: fine, fine: fn, ...(nThin ? { thin } : {}) }, sharp: SHARP_OF_MAT, field: FIELD_MAT, ramp: this.ramp };
  }

  /** sampleAt over a box of voxels (o: its low corner, n: its size) into data, row by row. */
  gatherFine(data, o, n) {
    const it = this.gatherFineSteps(data, o, n);
    while (!it.next().done);
  }

  /** gatherFine in steps: a slab of z a step. thin (optional): each solid sample's slab (render/thinVoxels.js thinCode). → how many thin. */
  *gatherFineSteps(data, o, n, thin = null) {
    const w = this.world;
    const { nx, ny, nz, mat, flags, dens } = w;
    const zEnd = Math.min(nz, this.cutZ ?? nz);
    const top = this.waterTop(), water = MAT.water;
    const apart = w.drawnApart;
    let k = 0, nThin = 0;
    for (let z = o[2]; z < o[2] + n[2]; z++, yield)
      for (let y = o[1]; y < o[1] + n[1]; y++) {
        // (rows inside the world: straight from its arrays; the rest as sampleAt says)
        if (y < 1 || y >= ny || z < 0 || z >= zEnd) {
          for (let x = o[0]; x < o[0] + n[0]; x++) data[k++] = this.sampleAt(x, y, z);
          continue;
        }
        const row = nx * (y + ny * z);
        for (let x = o[0]; x < o[0] + n[0]; x++, k++) {
          if (x < 0 || x >= nx) data[k] = this.landAround ? this.sampleAt(x, y, z) : 0;
          else {
            const i = row + x;
            const m = mat[i];
            data[k] = m && !(flags[i] & F_HIDDEN) && !(apart && apart[i]) && !(m === water && top && y >= top[x + nx * z]) ? (flags[i] & F_GROUND ? m | LAID_GROUND : m) : 0;
            if (thin && data[k] && dens && dens[i] < 1 && (thin[k] = thinCode(w, i))) nThin++;
          }
        }
      }
    return nThin;
  }

  /**
   * The ground's top in the columns of a chunk (the highest voxel of soil, sand, rock...); in a column
   * with none (land laid as a shell of concrete over nothing: the port's quays, its terminal yard,
   * baked from the coast by src/world/gen/port/coastBake.js), the top of its lowest solid run: what stands on it is over the ground, the
   * slab itself is not (it was 99 m up, and the whole yard was drawn as a flat roof's gravel).
   */
  groundOf(x0, z0, x1, z1) {
    const w = this.world;
    const { nx, ny, mat } = w;
    for (let z = z0; z < z1; z++)
      for (let x = x0; x < x1; x++) {
        const c = x + nx * z;
        let top = -1;
        for (let y = ny - 1; y >= 0; y--) {
          const m = mat[x + nx * (y + ny * z)];
          if (m && GROUND_MAT[m]) {
            top = y;
            break;
          }
        }
        if (top < 0) {
          let y = 0;
          while (y < ny && !mat[x + nx * (y + ny * z)]) y++;
          while (y < ny && mat[x + nx * (y + ny * z)]) y++;
          if (y > 0 && y < ny + 1 && mat[x + nx * (y - 1 + ny * z)]) top = y - 1;
        }
        this.groundTop[c] = top;
      }
  }

  buildChunk(ch) {
    const { sample, box, s } = this.chunkSampler(ch);
    const t0 = performance.now();
    // (a fine chunk's sheets drawn at their thickness: render/thinVoxels.js thinCode; WP-STUDS2)
    // (a coarse one's: its 2³ fine samples' slabs as one, render/mesher.js coarseThinCell; WP-STUDS3)
    const thinAt = !this.world.dens ? null : s === 1 ? (x, y, z) => this.thinAt(x, y, z) : (X, Y, Z) => this.coarseThinAt(X, Y, Z);
    const m = meshChunk(sample, box, { sharpOf: (mt) => SHARP_OF_MAT[mt], groundOf: (mt) => FIELD_MAT[mt] === 1, h: this.world.h, step: s, ramp: this.ramp, thinAt });
    this.stats.lastChunkMs = performance.now() - t0;
    this.finishChunk(ch, m, m ? expandMesh(m) : null, s);
  }

  /** A chunk's samples (sample(x, y, z): its material there, 0 empty), the box it owns and its step (1, or 2 coarse). */
  chunkSampler(ch) {
    const w = this.world;
    const C = CHUNK;
    const s = ch.lod ? 2 : 1;
    const x0 = ch.x * C, y0 = ch.y * C, z0 = ch.z * C;
    const x1 = Math.min(x0 + C, w.nx), y1 = Math.min(y0 + C, w.ny), z1 = Math.min(z0 + C, w.nz);
    let sample = (x, y, z) => this.sampleAt(x, y, z);
    // (the chunks on the world's low sides own the faces against the outside there too; with land round it there are
    // none: its ground carried on, sampleAt, and the surface ends at the box's side, not a voxel past it)
    const lo = this.landAround ? 0 : -1;
    let box = [x0 || lo, y0, z0 || lo, x1, y1, z1];
    if (s > 1) {
      // coarse: a sample per 2³ voxels, the topmost solid's material; one sample of overlap round it
      sample = (X, Y, Z) => {
        for (let dy = 1; dy >= 0; dy--)
          for (let dz = 0; dz < 2; dz++)
            for (let dx = 0; dx < 2; dx++) {
              const m = this.sampleAt(X * 2 + dx, Y * 2 + dy, Z * 2 + dz);
              if (m) return m;
            }
        return 0;
      };
      box = [Math.floor(x0 / 2) - 1, Math.floor(y0 / 2) - 1, Math.floor(z0 / 2) - 1, Math.ceil(x1 / 2) + 1, Math.ceil(y1 / 2) + 1, Math.ceil(z1 / 2) + 1];
    }
    return { sample, box, s };
  }


  /** The voxel under vertex v of mesh m (half a voxel in from its surface along its normal), or −1. */
  voxelUnder(m, v) {
    const w = this.world;
    const nxv = m.nrm[v * 3], nyv = m.nrm[v * 3 + 1], nzv = m.nrm[v * 3 + 2];
    const ix = Math.floor(m.pos[v * 3] / w.h - nxv * 0.5), iy = Math.floor(m.pos[v * 3 + 1] / w.h - nyv * 0.5), iz = Math.floor(m.pos[v * 3 + 2] / w.h - nzv * 0.5);
    if (ix < 0 || iy < 0 || iz < 0 || ix >= w.nx || iy >= w.ny || iz >= w.nz) return -1;
    return ix + w.nx * (iy + w.ny * iz);
  }

  /** A chunk's mesh (m: render/mesher.js meshChunk's, e: expandMesh's; null: nothing there) made ready to draw: its layers, its height over the ground. */
  finishChunk(ch, m, e, s) {
    const w = this.world;
    const C = CHUNK;
    const x0 = ch.x * C, z0 = ch.z * C;
    this.groundOf(x0, z0, Math.min(x0 + C, w.nx), Math.min(z0 + C, w.nz));
    this.stats.meshed++;
    if (!m) {
      ch.data = null;
      return;
    }
    // (coarse: its ground laid onto the fine ground's height, render/mesher.js snapToGround)
    if (s > 1 && e) {
      const { nx, ny, nz, mat } = w;
      const cache = new Map();
      const topAt = (cx, cz) => {
        if (cx < 0 || cz < 0 || cx >= nx || cz >= nz) return NaN;
        const c = cx + nx * cz;
        let t = cache.get(c);
        if (t !== undefined) return t;
        t = NaN;
        for (let y = ny - 1; y >= 0; y--) {
          const mt = mat[cx + nx * (y + ny * cz)];
          if (mt && GROUND_MAT[mt]) {
            t = (y + 1) * w.h;
            break;
          }
        }
        cache.set(c, t);
        return t;
      };
      if (snapToGround(m, topAt, w.h, (mt) => FIELD_MAT[mt] === 1)) for (let k = 0; k < e.count; k++) e.position[k * 3 + 1] = m.pos[e.vert[k] * 3 + 1];
    }
    const nv = m.pos.length / 3;
    // per unique vertex: the voxels round it (its cell's solid samples, in voxels), its occlusion and height over the ground
    const cells = m.cell;
    const above = new Float32Array(nv);
    const { nx, nz } = w;
    for (let v = 0; v < nv; v++) {
      const gx = Math.max(0, Math.min(nx - 1, Math.floor(m.pos[v * 3] / w.h)));
      const gz = Math.max(0, Math.min(nz - 1, Math.floor(m.pos[v * 3 + 2] / w.h)));
      const gt = this.groundTop[gx + nx * gz];
      above[v] = gt < 0 ? 99 : Math.max(0, m.pos[v * 3 + 1] - (gt + 1) * w.h);
    }
    // each vertex's layer: its material's, the ground under the trees as the forest's floor
    // (render/forestFloor.js: leaf or needle litter, mossy rock tops), the same for every triangle round it
    const FC = this.floor;
    const lay = new Uint8Array(nv);
    for (let v = 0; v < nv; v++) {
      const L = PBR_OF_MAT[m.mat[v]];
      if (!FC) lay[v] = L;
      else {
        const gx = m.pos[v * 3] / w.h, gz = m.pos[v * 3 + 2] / w.h;
        const gt = this.groundTop[Math.max(0, Math.min(nx - 1, Math.floor(gx))) + nx * Math.max(0, Math.min(nz - 1, Math.floor(gz)))];
        lay[v] = floorLayer(FC, L, gx, gz, m.pos[v * 3 + 1] > (gt + 1) * w.h - 0.6);
      }
    }
    // a finish over what it is made of (a prim's `finish`, sim/world.js setFinish: a concrete wall
    // rendered and painted drawn as plaster); those laid so are not taken for a street after
    const FIN = w.finish ? finishLayers(w) : null;
    const fin = FIN ? new Uint8Array(nv) : null;
    if (FIN)
      for (let v = 0; v < nv; v++) {
        const i = this.voxelUnder(m, v);
        if (i < 0 || !w.finish[i] || !w.mat[i] || PBR_OF_MAT[w.mat[i]] !== lay[v]) continue;
        const L = FIN[w.finish[i] - 1];
        if (L == null) continue;
        lay[v] = L;
        fin[v] = 1;
      }
    // concrete laid as a street: asphalt, paving; a lawn's soil: grass (streetLayer; the voxel under the surface there)
    const T = w.tint;
    for (let v = 0; v < nv; v++) {
      if (fin?.[v]) continue;
      if (lay[v] !== L_CONCRETE && lay[v] !== L_SOIL && lay[v] !== L_PLASTER) continue;
      const nxv = m.nrm[v * 3], nyv = m.nrm[v * 3 + 1], nzv = m.nrm[v * 3 + 2];
      const ix = Math.floor(m.pos[v * 3] / w.h - nxv * 0.5), iy = Math.floor(m.pos[v * 3 + 1] / w.h - nyv * 0.5), iz = Math.floor(m.pos[v * 3 + 2] / w.h - nzv * 0.5);
      if (ix < 0 || iy < 0 || iz < 0 || ix >= nx || iy >= w.ny || iz >= nz) continue;
      const i = ix + nx * (iy + w.ny * iz);
      if (!w.mat[i] || PBR_OF_MAT[w.mat[i]] !== lay[v]) continue;
      lay[v] = streetLayer(lay[v], T[i * 3], T[i * 3 + 1], T[i * 3 + 2], nyv, above[v]);
    }
    // the shore: at the sea's edge the ground wet sand (the swash, a hand's breadth under the still
    // sea to a little over it), above it a strip of dry sand where it was grass or earth
    if (w.sea && !w.vacuum) shoreLayers(lay, m.pos, nv, w.sea.level);
    const ids = new Float32Array(e.count * 3);
    // (the layers this chunk shows: baked when first seen, render/pbr.js pbrWant)
    for (let v = 0; v < lay.length; v++) pbrWant(lay[v]);
    for (let t = 0; t < e.count; t += 3) for (let q = 0; q < 3; q++) ids[t * 3 + q] = ids[t * 3 + 3 + q] = ids[t * 3 + 6 + q] = lay[e.vert[t + q]];
    if (m.fmat) paneByFace(ids, m.fmat, e.count);
    ch.data = { m, e, nv, cells, step: s, above, ids, roof: roofShare(w, m.pos, m.nrm, nv), col: new Float32Array(nv * 3), glow: new Float32Array(nv * 3), misc: new Float32Array(nv * 2) };
  }

  /** One mesh of a batch's chunks (their arrays end to end). */
  buildBatch(b) {
    b.dirty = false;
    const parts = b.chunks.filter((c) => c.data);
    this.disposeBatch(b);
    if (!parts.length) return;
    let n = 0;
    for (const c of parts) n += c.data.e.count;
    const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), ids = new Float32Array(n * 3), corner = new Float32Array(n);
    let o = 0;
    for (const c of parts) {
      const e = c.data.e;
      c.data.offset = o;
      pos.set(e.position, o * 3);
      nrm.set(e.normal, o * 3);
      ids.set(c.data.ids, o * 3);
      for (let k = 0; k < e.count; k++) corner[o + k] = e.corner[k];
      o += e.count;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    geo.setAttribute('aPbrIds', new THREE.BufferAttribute(ids, 3));
    geo.setAttribute('aPbrCorner', new THREE.BufferAttribute(corner, 1));
    // (under a roof, 0..1: render/pbr.js PBR_ROOF_GLSL)
    const roof = new Float32Array(n);
    let q = 0;
    for (const c of parts) {
      const e = c.data.e, R = c.data.roof;
      if (R) for (let k = 0; k < e.count; k++) roof[q + k] = R[e.vert[k]];
      q += e.count;
    }
    geo.setAttribute('aPbrRoof', new THREE.BufferAttribute(roof, 1));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aPbrMisc', new THREE.BufferAttribute(new Float32Array(n * 4).fill(1), 4).setUsage(THREE.DynamicDrawUsage));
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    const mesh = new THREE.Mesh(geo, this.material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.batch = b;
    // (behind a hill or a block as the eye sees it: left out of the eye's draws, render/culling.js)
    occludeeBox(mesh, geo.boundingBox, { kind: 'chunk' });
    // (drawn too into the snow's bed: render/snow.js drawBed, again when a batch was built again)
    mesh.layers.enable(SNOW_BED_LAYER);
    this.batchVersion = (this.batchVersion ?? 0) + 1;
    b.mesh = mesh;
    // (what it was built from: a chunk meshed again meanwhile is only shaded once its batch is rebuilt)
    b.parts = parts.map((c) => ({ ch: c, data: c.data }));
    b.shaded = false;
    this.group.add(mesh);
    let tris = 0;
    let nb = 0;
    for (const bb of this.batches) if (bb.mesh) {
      tris += bb.mesh.geometry.attributes.position.count / 3;
      nb++;
    }
    this.stats.tris = tris;
    this.stats.batches = nb;
  }

  /** A voxel's shading (memoised for this pass): its colour multiplier, glow, wet and char. */
  voxelShade(i, time) {
    if (this.stamp[i] === this.pass) return;
    this.stamp[i] = this.pass;
    const w = this.world;
    const o = i * 3;
    const thermal = this.mode === 'thermal';
    shadeVoxel(w, i, time, this.mode, this.vcol, this.vglow, o);
    const wet = SHADE_OUT.wet;
    const ch = thermal ? 0 : w.char[i];
    if (ch > 0) {
      // the colour without the char (the char's own texture is drawn over it, by how charred)
      w.char[i] = 0;
      const g0 = this.vglow[o], g1 = this.vglow[o + 1], g2 = this.vglow[o + 2];
      shadeVoxel(w, i, time, this.mode, this.vcol, this.vglow, o);
      this.vglow[o] = g0;
      this.vglow[o + 1] = g1;
      this.vglow[o + 2] = g2;
      w.char[i] = ch;
    }
    if (!thermal) {
      // a multiplier of the texture: the voxel's colour against its own (its damage: scorching,
      // soot, wet, foam) and, by the material's weight, against the texture's (its paint)
      const mt = w.mat[i];
      const k = TINT_W[mt];
      const base = PBR_BASE_LINEAR[PBR_OF_MAT[mt]];
      const t = w.tint;
      for (let c = 0; c < 3; c++) {
        const tl = Math.max(0.004, (t[o + c] / 255) ** 2);
        const v = this.vcol[o + c] * ((1 - k) / tl + k / Math.max(0.01, base[c]));
        this.vcol[o + c] = Math.min(3, v);
      }
    }
    this.vmisc[i * 2] = ch;
    this.vmisc[i * 2 + 1] = wet;
  }

  /**
   * Colour the vertices from the voxels round them: every chunk after it is meshed, then only
   * those with an awake block of the simulation in them (sim/activity.js; a sleeping one is as it was).
   */
  shade(time, fresh = false) {
    const w = this.world;
    // (another mode, a new world: all of it now; fresh: only the batches not shaded yet, now:
    // unshaded they must not show; else within the budget, on from where it left off)
    const full = this.shadeAll || this.shadedMode !== this.mode;
    const all = full || !w.blockAct || !(w.asleep > 0);
    if (fresh && !full) {
      const was = this.shadeAt;
      this.shadeAt = 0;
      this.shadeFresh = true;
      try {
        return this.shadeRange(time, true, all);
      } finally {
        this.shadeFresh = false;
        this.shadeAt = was;
      }
    }
    this.shadeAll = false;
    return this.shadeRange(time, full, all);
  }

  shadeRange(time, full, all) {
    const w = this.world;
    this.shadedMode = this.mode;
    this.uniforms.uPbrOn.value = this.mode === 'thermal' ? 0 : 1;
    this.pass++;
    const { nx, ny, nz, mat, flags } = w;
    const C = CHUNK;
    const V = 2 * AB;
    const [bx, by] = w.blockDim ?? [0, 0];
    const t0 = performance.now();
    const n = this.batches.length;
    const k0 = full ? 0 : Math.min(this.shadeAt, n);
    for (let k = k0; k < n; k++) {
      if (!full && k > k0 && performance.now() - t0 > this.shadeMs) {
        this.shadeAt = k; // (on from here next frame)
        return false;
      }
      const b = this.batches[k];
      if (!b.mesh || (this.shadeFresh && b.shaded)) continue;
      let any = false;
      for (const part of b.parts) {
        const ch = part.ch;
        const D = part.data;
        if (!all && b.shaded) {
          // (any awake block over the chunk?)
          let awake = false;
          const x0 = (ch.x * C) / V, x1 = Math.min(nx, ch.x * C + C) / V;
          const y0 = (ch.y * C) / V, y1 = Math.min(ny, ch.y * C + C) / V;
          const z0 = (ch.z * C) / V, z1 = Math.min(nz, ch.z * C + C) / V;
          for (let z = Math.floor(z0); z < Math.ceil(z1) && !awake; z++)
            for (let y = Math.floor(y0); y < Math.ceil(y1) && !awake; y++)
              for (let x = Math.floor(x0); x < Math.ceil(x1); x++)
                if (w.blockAct[x + bx * (y + by * z)]) {
                  awake = true;
                  break;
                }
          if (!awake) continue;
        }
        any = true;
        const cr = D.cells;
        const s = D.step;
        for (let v = 0; v < D.nv; v++) {
          let r = 0, g = 0, bl = 0, gr = 0, gg = 0, gb = 0, ch2 = 0, we = 0, cnt = 0;
          const cx = cr[v * 3] * s, cy = cr[v * 3 + 1] * s, cz = cr[v * 3 + 2] * s;
          const span = 2 * s;
          for (let dz = 0; dz < span; dz++)
            for (let dy = 0; dy < span; dy++)
              for (let dx = 0; dx < span; dx++) {
                const x = cx + dx, y = cy + dy, z = cz + dz;
                if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) continue;
                const i = x + nx * (y + ny * z);
                // (a hidden voxel is drawn by its own mesh, a library object's, a car's: not the surface's colour. Taken in,
                // the lawn under a park's shrub took the shrub's leaves' colour, its bottom voxels' shape: WP-PARKS4)
                if (!mat[i] || flags[i] & F_HIDDEN) continue;
                this.voxelShade(i, time);
                const o = i * 3;
                r += this.vcol[o];
                g += this.vcol[o + 1];
                bl += this.vcol[o + 2];
                gr += this.vglow[o];
                gg += this.vglow[o + 1];
                gb += this.vglow[o + 2];
                ch2 += this.vmisc[i * 2];
                we += this.vmisc[i * 2 + 1];
                cnt++;
              }
          if (!cnt) continue;
          const o = v * 3;
          D.col[o] = r / cnt;
          D.col[o + 1] = g / cnt;
          D.col[o + 2] = bl / cnt;
          D.glow[o] = gr / cnt;
          D.glow[o + 1] = gg / cnt;
          D.glow[o + 2] = gb / cnt;
          D.misc[v * 2] = ch2 / cnt;
          D.misc[v * 2 + 1] = we / cnt;
        }
        // scattered to the triangles' corners
        const geo = b.mesh.geometry;
        const col = geo.attributes.color.array, glow = geo.attributes.aGlow.array, misc = geo.attributes.aPbrMisc.array;
        const { e, m, above } = D;
        const off = D.offset;
        for (let k = 0; k < e.count; k++) {
          const v = e.vert[k];
          const q = (off + k) * 3;
          col[q] = D.col[v * 3];
          col[q + 1] = D.col[v * 3 + 1];
          col[q + 2] = D.col[v * 3 + 2];
          glow[q] = D.glow[v * 3];
          glow[q + 1] = D.glow[v * 3 + 1];
          glow[q + 2] = D.glow[v * 3 + 2];
          const p = (off + k) * 4;
          misc[p] = m.ao[v];
          misc[p + 1] = above[v];
          misc[p + 2] = D.misc[v * 2];
          misc[p + 3] = D.misc[v * 2 + 1];
        }
        // (only this chunk's corners go to the GPU: a batch is 8 chunks, and in a fire a few of them
        // are shaded again every 60 ms; the whole batch's three attributes went up each time)
        geo.attributes.color.addUpdateRange(off * 3, e.count * 3);
        geo.attributes.aGlow.addUpdateRange(off * 3, e.count * 3);
        geo.attributes.aPbrMisc.addUpdateRange(off * 4, e.count * 4);
      }
      if (any) {
        const geo = b.mesh.geometry;
        geo.attributes.color.needsUpdate = true;
        geo.attributes.aGlow.needsUpdate = true;
        geo.attributes.aPbrMisc.needsUpdate = true;
      }
      b.shaded = true;
    }
    if (!this.shadeFresh) this.shadeAt = 0;
    return true;
  }

  /** Raycast the surface; the voxel behind the hit. */
  pick(raycaster) {
    const meshes = this.batches.filter((b) => b.mesh).map((b) => b.mesh);
    const hits = raycaster.intersectObjects(meshes, false);
    if (!hits.length) return null;
    const hit = hits[0];
    const w = this.world;
    const p = this.group.worldToLocal(hit.point.clone());
    const nrm = hit.face ? hit.face.normal : new THREE.Vector3(0, 1, 0);
    let best = -1;
    let bestD = Infinity;
    const bx = p.x - nrm.x * w.h * 0.5, by = p.y - nrm.y * w.h * 0.5, bz = p.z - nrm.z * w.h * 0.5;
    for (let dz = -1; dz <= 1; dz++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const i = w.voxelAt(bx + dx * w.h, by + dy * w.h, bz + dz * w.h);
          if (i < 0 || !w.mat[i]) continue;
          const c = w.center(...w.coords(i));
          const d = (c[0] - bx) ** 2 + (c[1] - by) ** 2 + (c[2] - bz) ** 2;
          if (d < bestD) {
            bestD = d;
            best = i;
          }
        }
    return { voxel: best, point: [hit.point.x, hit.point.y, hit.point.z], normal: [nrm.x, nrm.y, nrm.z] };
  }
}

export { CHUNK, BATCH, SHARP_OF_MAT, PBR };

/**
 * A pane drawn on its own voxel's faces (ids: a chunk's triangles' three layers each, fmat: each
 * triangle's face voxel's material, render/mesher.js): a triangle on a pane's face all glass, one on
 * a wall's face with no glass. By its corners (each corner the layer most of its voxels round it
 * are) a pane spilled past its frame onto the wall as a slanted blue blotch, its edges along the
 * triangles' diagonals, and on a 1 m city grid a window two panes wide showed blue a metre off it.
 */
export function paneByFace(ids, fmat, count) {
  const G = PBR.glass;
  for (let t = 0; t < count; t += 3) {
    const own = PBR_OF_MAT[fmat[t / 3]];
    const o = t * 3;
    let other = -1;
    for (let q = 0; q < 3; q++) if (ids[o + q] !== G) other = ids[o + q];
    if (own === G) {
      if (other < 0) continue;
      for (let c = 0; c < 9; c++) ids[o + c] = G;
    } else if (other < 0 || ids[o] === G || ids[o + 1] === G || ids[o + 2] === G) {
      const L = other < 0 ? own : other;
      for (let c = 0; c < 9; c++) if (ids[o + c] === G) ids[o + c] = L;
    }
  }
}

/**
 * What glows (molten rock, embers, hot iron: the voxels' heat colour) glows from its cracks: by the
 * surface's relief and a crust's broken plates, the hollows bright, the crust dark and cooling
 * (a lava pool was a flat grey slab under one even glow that bloomed into a sprite).
 */
export const GLOW_CRUST_GLSL = `
{
  float gl = max(vGlow.r, max(vGlow.g, vGlow.b));
  if (gl > 0.0) {
    float plates = abs(pbrVN(vPbrP.xz * 1.3 + 7.1) - pbrVN(vPbrP.xz * 1.3 + 2.3));
    float crk = smoothstep(0.6, 0.3, pbr.h + 0.35 * smoothstep(0.02, 0.16, plates) - 0.2);
    // (the crust over a bright melt dark, its cracks bright; the brightest held under the bloom's blow-out)
    totalEmissiveRadiance += vGlow * mix(0.14, 1.5, crk) / (1.0 + 0.25 * gl);
  }
}`;

/**
 * Per vertex (pos, nrm: a chunk's mesh, nv of them), how far it is under a roof (0 open to the
 * sky .. 1 roofed): of its column (half a voxel out along its normal) and the four round it, the
 * share with something solid over the vertex (render/pbr.js PBR_ROOF_GLSL: indoors the sky's
 * light comes in grey and less of it). The world's colTop: the highest solid of each column.
 */
export function roofShare(w, pos, nrm, nv) {
  const out = new Float32Array(nv);
  const { nx, nz, h, colTop } = w;
  if (!colTop) return out;
  for (let v = 0; v < nv; v++) {
    const x = pos[v * 3] / h + nrm[v * 3] * 0.5, y = pos[v * 3 + 1] / h + nrm[v * 3 + 1] * 0.5, z = pos[v * 3 + 2] / h + nrm[v * 3 + 2] * 0.5;
    const cx = Math.floor(x), cz = Math.floor(z);
    let n = 0, c = 0;
    for (const [dx, dz] of ROUND5) {
      const ix = cx + dx * 2, iz = cz + dz * 2;
      if (ix < 0 || iz < 0 || ix >= nx || iz >= nz) continue;
      n++;
      // (a solid at least a voxel and a half over it: a ceiling, a roof; not the vertex's own voxel)
      const t = colTop[ix + nx * iz];
      if (t + 1 <= y + 1.5) continue;
      // (a tree's crown is not a roof: the forest floor keeps the sky's light)
      const i = ix + nx * (t + w.ny * iz);
      if ((w.flags && w.flags[i] & F_HIDDEN) || OPEN_OVER.has(w.mat[i])) continue;
      c++;
    }
    out[v] = n ? c / n : 0;
  }
  return out;
}
const ROUND5 = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]];
const OPEN_OVER = new Set(['leaves', 'needles', 'twigs', 'bark', 'oak', 'pine', 'willow', 'deadWood'].map((n) => MAT[n]).filter((m) => m != null));

/** Whether world b is laid out as world a (its size in voxels, their size, its sea): a's chunks are b's (WorldSurface carry). */
export function sameFrame(a, b) {
  return a.nx === b.nx && a.ny === b.ny && a.nz === b.nz && a.h === b.h && a.mat.constructor === b.mat.constructor && (a.sea?.level ?? null) === (b.sea?.level ?? null) && !!a.vacuum === !!b.vacuum;
}

/**
 * The columns (x + nx·z) where world b differs from world a in what the surface draws: a voxel's
 * material, its hidden flag, its colour, its finish; and the crowns' cover over the ground (fa, fb:
 * render/forestFloor.js canopyOf, or null). A Uint8Array of nx·nz, 1 where changed; null when they
 * cannot be compared. The arrays compared four bytes at a time where they line up (~20 MB of voxels
 * in a few tens of ms).
 */
export function changedColumns(a, b, fa = null, fb = null) {
  if (!sameFrame(a, b)) return null;
  const { nx, ny, nz } = b;
  const col = new Uint8Array(nx * nz);
  const plane = nx * ny;
  const mark = (i) => {
    col[(i % nx) + nx * ((i / plane) | 0)] = 1;
  };
  diffArrays(a.mat, b.mat, 0, mark);
  diffArrays(a.flags, b.flags, F_HIDDEN, mark);
  diffArrays(a.tint, b.tint, 0, mark, 3);
  if (a.finish || b.finish) {
    if (a.finish && b.finish) diffArrays(a.finish, b.finish, 0, mark);
    else for (let i = 0, f = a.finish ?? b.finish; i < f.length; i++) if (f[i]) mark(i);
  }
  // (the litter under the crowns, blurred past their edges: where its cover changed)
  if (fa || fb) {
    const z0 = new Float32Array(nx * nz);
    const la = fa?.leaf ?? z0, lb = fb?.leaf ?? z0, na = fa?.needle ?? z0, nb = fb?.needle ?? z0;
    for (let c = 0; c < nx * nz; c++) if (la[c] !== lb[c] || na[c] !== nb[c]) col[c] = 1;
  }
  return col;
}

/**
 * Where typed arrays a and b differ (in the bits of `mask` per element when given, else in all of
 * them): mark(i) for each voxel i that differs (per: elements a voxel). A word of four bytes at a time
 * where both line up, then the elements of a word that differs.
 */
function diffArrays(a, b, mask, mark, per = 1) {
  if (!a || !b) return;
  const n = Math.min(a.length, b.length);
  const bytes = a.BYTES_PER_ELEMENT;
  const words = bytes === 1 && a.byteOffset % 4 === 0 && b.byteOffset % 4 === 0;
  let i = 0;
  if (words) {
    const W = n >> 2;
    const A = new Uint32Array(a.buffer, a.byteOffset, W), B = new Uint32Array(b.buffer, b.byteOffset, W);
    const M = mask ? (mask | (mask << 8) | (mask << 16) | (mask << 24)) >>> 0 : 0xffffffff;
    for (let k = 0; k < W; k++) {
      if (((A[k] ^ B[k]) & M) === 0) continue;
      for (let j = k * 4; j < k * 4 + 4; j++) if ((mask ? (a[j] ^ b[j]) & mask : a[j] !== b[j])) mark((j / per) | 0);
    }
    i = W * 4;
  }
  for (; i < n; i++) if (mask ? (a[i] ^ b[i]) & mask : a[i] !== b[i]) mark((i / per) | 0);
  // (one longer than the other: the rest differs)
  for (let j = n; j < Math.max(a.length, b.length); j++) mark((j / per) | 0);
}

/**
 * The chunks within a margin of a changed column (col: changedColumns') marked dirty, every chunk of
 * the column of chunks (a column's ground top and the roofs over it are the whole column's); the
 * margin is chunkHash's (5 voxels round a chunk), twice that for a coarse one. How many.
 */
export function markChunks(chunks, col, nx, nz, C = CHUNK) {
  // (a sum over the columns: any changed in a box of them at once)
  const S = new Int32Array((nx + 1) * (nz + 1));
  for (let z = 0; z < nz; z++) {
    let run = 0;
    for (let x = 0; x < nx; x++) {
      run += col[x + nx * z];
      S[x + 1 + (nx + 1) * (z + 1)] = S[x + 1 + (nx + 1) * z] + run;
    }
  }
  const any = (x0, z0, x1, z1) => {
    x0 = Math.max(0, x0);
    z0 = Math.max(0, z0);
    x1 = Math.min(nx, x1);
    z1 = Math.min(nz, z1);
    if (x1 <= x0 || z1 <= z0) return false;
    const W = nx + 1;
    return S[x1 + W * z1] - S[x0 + W * z1] - S[x1 + W * z0] + S[x0 + W * z0] > 0;
  };
  let n = 0;
  for (const ch of chunks) {
    const m = ch.lod ? 12 : 6;
    if (!ch.dirty && !any(ch.x * C - m, ch.z * C - m, ch.x * C + C + m, ch.z * C + C + m)) continue;
    ch.dirty = true;
    n++;
  }
  return n;
}
