import * as THREE from 'three';
import { material } from './pbr.js';
import { lod } from './lod.js';
import { F_FALLING, F_HIDDEN, TMAX_STEP } from '../sim/world.js';
import { MATERIALS } from '../sim/materials.js';
import { AB } from '../sim/activity.js';
import { partsFromDrawing } from './villageKit.js';
import { buildingDrawing } from '../models/buildingFile.js';
import { buildProp } from './villageProps.js';
import { buildDocks } from './docks.js';
import { patchShader } from './shaderPatch.js';

/**
 * The harbour village's buildings and props drawn as modelled meshes over their voxels
 * (library/models/villageHouse.json, library/models/villageProp.json; the props' `{ type: 'village', kind }`). The
 * voxels stay the simulation (heat, fire, char, breaking, falling) but are hidden; this draws the
 * model in their place (a house its file, buildings/village/*: made by the old render/villageHouse.js, which is no longer
 * in src/, FEAT-491 stage 3; a prop its file or render/villageProps.js) and keeps it true to them:
 *
 *  - every part is tied to the voxels under it when it is built (those of its object inside its
 *    bounds, else the nearest); a part follows them: it chars (darkens) as they char, is sooted
 *    where stone has been hot, glows where they glow, and once most of them have burnt away,
 *    broken off or fallen it is gone from the mesh, and what is left of its voxels (the charcoal,
 *    the stones) shows as voxels; its voxels falling (a collapse) fall as voxels;
 *  - drawing: per object, one merged mesh per material (and one for its fine detail), every part
 *    a range of its vertices (vertex colours: its tint and char; a vertex attribute: its glow); the
 *    repeated pieces (tiles, shingles, planks, staves, cobbles) one instanced mesh per shape,
 *    every part an instance. Removing a part collapses its vertices (or its instance's matrix);
 *  - level of detail (render/lod.js, by its size on the screen, VILLAGE_LOD): 0 all of it;
 *    1 without the fine detail (nails, hinges, leading, flowers) and its shadows; 2 the voxels
 *    themselves (shown again), the meshes hidden.
 *
 * The materials are the PBR library's (render/pbr.js), one set per object (its ground height for
 * the dirt near the ground), with a glow added (one more program per variant, shared by all).
 */

/** The screen sizes (px, radius) where it drops a level: detail off, then the voxels. */
export const VILLAGE_LOD = [[95, 70], [10, 7]];

/** The models by kind. */
export const VILLAGE_KINDS = {
  house: (p) => houseFromFile(p.file),
  // (the props: their files, PLAN3 HN; the landing stage and the cobbles still made in code)
  ...Object.fromEntries(['barrel', 'crate', 'cart', 'well', 'fence', 'woodpile', 'sacks', 'lantern', 'stall', 'forge', 'hive', 'dung'].map((k) => [k, (p) => propFromFile(p)])),
  // (the drone camp's pieces: its layout file props/military/drone-camp laid for its ctx, FEAT-485)
  camp: (p) => propFromFile(p),
  landing: (p, ctx) => buildProp('landing', p, ctx),
  cobbles: (p, ctx) => buildProp('cobbles', p, ctx),
  docks: (p, ctx) => buildDocks(p, ctx),
};

/**
 * A village prop's drawing read from its file (library/models/villageProp.json: { file, ctx (its parameters as its layout reads
 * them), tint }): its parts, every tint times the placement's; or null.
 */
function propFromFile(p) {
  const D = p.file ? buildingDrawing(p.file, p.ctx ?? {}) : null;
  if (!D) {
    console.warn(`village: no drawing for the prop ${p.file}`);
    return null;
  }
  const t = p.tint ?? [1, 1, 1];
  if (t.some((v) => v !== 1)) {
    const mul = (c) => c.map((v, a) => v * t[a]);
    D.pieces = D.pieces.map((q) => ({ ...q, tint: mul(q.tint ?? [1, 1, 1]) }));
    D.insts = D.insts.map((L) => ({ ...L, tint: mul(L.tint ?? [1, 1, 1]) }));
  }
  return { parts: partsFromDrawing(D) };
}

/** A village house's drawing read from its file (world/gen/building/villageHouseDesign.js wrote it; PLAN3 HI): its parts, or null. */
function houseFromFile(file) {
  const D = file ? buildingDrawing(file) : null;
  if (!D) {
    console.warn(`village: no drawing for the house ${file}`);
    return null;
  }
  return { parts: partsFromDrawing(D) };
}

/** The palette: a key of the parts -> the library's material and options. */
export const PALETTE = {
  stone: ['stoneRubble', { scale: 0.55 }],
  ashlar: ['stoneAshlar', { scale: 0.35, moss: 0.6 }],
  plaster: ['plaster', { scale: 0.7 }],
  oak: ['timberBeam', { scale: 0.6, color: [0.85, 0.78, 0.72] }],
  board: ['timberPlanks', { scale: 0.45 }],
  tile: ['clay', { scale: 0.6, moss: 1.5 }], // (roof tiles, ridge tiles, chimney pots)
  shingle: ['timberPlanks', { scale: 0.25, color: [0.78, 0.7, 0.62], moss: 1.5 }],
  thatch: ['thatch', { scale: 0.7, side: THREE.DoubleSide }],
  straw: ['straw', { scale: 0.5 }],
  iron: ['wroughtIron', { scale: 0.5 }], // (straps, hinges, cames, hoops, the smith's work: all wrought)
  steel: ['steel', { scale: 0.5 }],
  glass: ['glass', { transparent: true, opacity: 0.55, color: [0.6, 0.68, 0.68], roughness: 0.05 }],
  soil: ['soil', { scale: 0.4 }],
  leaf: ['moss', { scale: 0.3, color: [0.6, 0.85, 0.45] }],
  petal: ['cloth', { scale: 0.2, color: [1.4, 1.4, 1.4] }],
  bark: ['bark', { scale: 0.5 }],
  wood: ['timberPlanks', { scale: 0.3, color: [0.95, 0.85, 0.75] }],
  endgrain: ['timberBeam', { scale: 0.15, color: [1.25, 1.1, 0.85] }],
  cloth: ['cloth', { scale: 0.6 }],
  rope: ['rope', { scale: 1 }],
  net: ['net', { scale: 0.7, side: THREE.DoubleSide }],
  sack: ['burlap', { scale: 1, color: [1.25, 1.25, 1.3] }], // (the sacks' tints are cloth's: lifted)
  leather: ['leather', { scale: 1 }],
  coal: ['char', { scale: 0.3 }],
  cobble: ['stoneRubble', { scale: 0.25 }],
  weed: ['algae', { scale: 0.5 }],
  barnacle: ['stoneRubble', { scale: 0.12, color: [1.3, 1.28, 1.2] }],
  water: ['glass', { transparent: true, opacity: 0.75, color: [0.2, 0.28, 0.27], roughness: 0.05 }],
  brick: ['brick', { scale: 0.4 }],
  // (a city building's parts, library/models/cityBuilding.json assembledDrawing: the sim materials its files name)
  concrete: ['concrete', { scale: 0.6 }],
  plastic: ['paintedSteel', { scale: 0.8, color: [1.1, 1.1, 1.08], roughness: 1.6, metalness: 0.1 }],
  aluminium: ['steel', { scale: 0.5, color: [1.15, 1.15, 1.12], roughness: 1.4 }],
  glassPane: ['glass', { transparent: true, opacity: 0.45, color: [0.7, 0.76, 0.78], roughness: 0.06 }],
};

// (the glow: an attribute added to the library's shader; one more program per variant)
function glow(shader) {
  shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float aGlow;\nvarying float vGlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying float vGlow;')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n// embers: dull red to orange-yellow as it gets hotter\ntotalEmissiveRadiance += mix(vec3(0.9, 0.18, 0.04), vec3(1.0, 0.55, 0.15), vGlow) * vGlow * vGlow * 4.0;');
}
function withGlow(m) {
  const key = m.customProgramCacheKey();
  patchShader(m, 'glow', glow); // (after the library's own patch: render/shaderPatch.js chains them)
  m.customProgramCacheKey = () => `${key}|glow`;
  return m;
}

/** A palette material: per key, vertex colours or not (instances carry theirs), the ground's height. */
export function villageMaterial(key, vertexColors, groundY = -1e6) {
  const [name, o] = PALETTE[key] ?? PALETTE.plaster;
  const m = withGlow(material(name, { ...o, groundY }));
  m.vertexColors = vertexColors;
  m.name = `village:${key}`;
  return m;
}

const CHAR = new THREE.Color(0.055, 0.045, 0.04);
const isCombustible = (id) => !!MATERIALS[id]?.combustible;

export class VillageDrawing {
  /**
   * pr: the prop ({ kind, params, p, heading, owner }); world: the simulation's (none: drawn as
   * built, nothing tied); built: the model's parts, if made already (else made from pr).
   */
  constructor(pr, world, built = null) {
    this.pr = pr;
    this.world = world;
    this.group = new THREE.Group();
    this.group.name = `village:${pr.kind}`;
    const make = VILLAGE_KINDS[pr.kind];
    // (ctx.params: the placement's own, as the scene gives them: the docks' parts file is named by them, render/docks.js)
    const made = () => (make ? make({ ...(pr.params ?? {}), seed: (pr.params?.seed ?? 1) * 7 + (pr.owner ?? 0) * 13 }, { ground: world ? (x, z) => this.groundAt(x, z) : null, params: pr.params ?? {} }) : null);
    this.built = built ?? made();
    this.lodState = {};
    this.level = 0;
    this.check = 0;
    this.collapse = 0; // s left to sweep for its falling voxels
    this.stats = { parts: 0, gone: 0, merged: 0, instanced: 0, drawCalls: 0, tris: 0, inst: {} };
    // (a model whose file is still being read, { wait }: the docks' parts, asked for when drawn; built once it is in,
    // its voxels shown till then; render/props.js filesReady waits for it)
    if (this.built?.wait) {
      this.waiting = true;
      this.ready = this.built.wait.then(() => {
        this.waiting = false;
        this.built = made();
        this.finishBuild();
      });
      this.built = null;
      this.parts = null;
      return;
    }
    this.finishBuild();
  }

  /** Its meshes made from its parts, and tied to its voxels (once its parts are in). */
  finishBuild() {
    this.parts = this.built?.parts ?? null;
    if (!this.parts) return;
    this.buildMeshes();
    if (this.world) this.bind();
  }

  // ------------------------------------------------------------ meshes

  buildMeshes() {
    const B = this.parts;
    const list = B.list;
    const gy = this.pr.p?.[1] ?? -1e6;
    // (built again over another's: its materials, already compiled: render/frigate.js fitParts)
    const mats = (this.mats = this.built?.mats ?? new Map());
    const matOf = (key, vc) => {
      const k = `${key}|${vc}`;
      if (!mats.has(k)) mats.set(k, villageMaterial(key, vc, gy + 0.02));
      return mats.get(k);
    };
    this.meshes = [];
    // merged: by material and detail
    const groups = new Map();
    for (const p of list) {
      p.state = { char: 0, glow: 0, gone: false };
      if (p.inst) continue;
      const k = `${p.mat}|${p.detail ? 1 : 0}`;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(p);
    }
    for (const [k, ps] of groups) {
      let n = 0;
      for (const p of ps) for (const g of p.geos) n += g.attributes.position.count;
      if (!n) continue;
      const P = new Float32Array(n * 3);
      const N = new Float32Array(n * 3);
      const C = new Float32Array(n * 3);
      const Gl = new Float32Array(n);
      let o = 0;
      for (const p of ps) {
        const start = o;
        for (const g of p.geos) {
          P.set(g.attributes.position.array, o * 3);
          N.set(g.attributes.normal.array, o * 3);
          o += g.attributes.position.count;
        }
        for (let v = start; v < o; v++) C.set(p.tint, v * 3);
        if (p.lit) Gl.fill(p.lit, start, o);
        p.range = [start, o - start];
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(N, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(C, 3));
      geo.setAttribute('aGlow', new THREE.BufferAttribute(Gl, 1));
      geo.computeBoundingSphere();
      geo.computeBoundingBox();
      const [mat, det] = k.split('|');
      const mesh = new THREE.Mesh(geo, matOf(mat, true));
      // (fine detail casts no shadow: hinges, leading, flowers; a shadow pass the fewer)
      mesh.castShadow = det !== '1';
      mesh.receiveShadow = true;
      mesh.userData.detail = det === '1';
      mesh.userData.village = true;
      for (const p of ps) p.mesh = mesh;
      this.group.add(mesh);
      this.meshes.push(mesh);
      this.stats.merged++;
      this.stats.tris += n / 3;
    }
    // instanced: by shape
    const inst = new Map();
    for (const p of list) if (p.inst) (inst.get(p.inst) ?? inst.set(p.inst, []).get(p.inst)).push(p);
    for (const [key, ps] of inst) {
      const shape = B.shapes.get(key);
      const geo = shape.geo.clone();
      geo.setAttribute('aGlow', new THREE.InstancedBufferAttribute(new Float32Array(ps.length), 1));
      const mesh = new THREE.InstancedMesh(geo, matOf(shape.mat, false), ps.length);
      const c = new THREE.Color();
      ps.forEach((p, k) => {
        mesh.setMatrixAt(k, p.matrix);
        mesh.setColorAt(k, c.setRGB(p.tint[0], p.tint[1], p.tint[2]));
        if (p.lit) geo.attributes.aGlow.setX(k, p.lit);
        p.mesh = mesh;
        p.slot = k;
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.village = true;
      mesh.userData.instKey = key;
      this.group.add(mesh);
      this.meshes.push(mesh);
      this.stats.instanced++;
      this.stats.inst[key] = ps.length;
      this.stats.tris += (geo.attributes.position.count / 3) * ps.length;
    }
    this.stats.parts = list.length;
    this.stats.drawCalls = this.meshes.length;
    const box = new THREE.Box3();
    for (const m of this.meshes) {
      m.geometry.computeBoundingBox?.();
      if (m.isInstancedMesh) {
        m.computeBoundingBox();
        box.union(m.boundingBox);
      } else box.union(m.geometry.boundingBox);
    }
    this.box = box;
  }

  // ------------------------------------------------------------ voxels

  /** The ground's height (the object's frame) under a point of it: the top of the voxels there. */
  groundAt(x, z) {
    const w = this.world;
    const { p: O, c, s } = this.frame();
    const wx = O[0] + c * x + s * z;
    const wz = O[2] - s * x + c * z;
    const cx = Math.floor(wx / w.h);
    const cz = Math.floor(wz / w.h);
    if (cx < 0 || cz < 0 || cx >= w.nx || cz >= w.nz) return 0;
    for (let y = w.ny - 1; y >= 0; y--) {
      const i = w.idx(cx, y, cz);
      if (w.mat[i] && !MATERIALS[w.mat[i]]?.liquid && MATERIALS[w.mat[i]]?.name !== 'water') return (y + 1) * w.h - O[1];
    }
    return 0;
  }

  /** The object's frame: local -> world (the voxels' coordinates). */
  frame() {
    const p = this.pr.p ?? [0, 0, 0];
    const a = this.pr.heading ?? 0;
    return { p, c: Math.cos(a), s: Math.sin(a) };
  }

  /** Tie every part to the voxels it stands for. */
  bind() {
    const w = this.world;
    const owner = this.pr.owner ?? -1;
    const { p: O, c, s } = this.frame();
    const h = w.h;
    // (three's rotation about y: x' = c x + s z, z' = -s x + c z)
    const toW = (x, y, z) => [O[0] + c * x + s * z, O[1] + y, O[2] - s * x + c * z];
    const toL = (x, y, z) => {
      const dx = x - O[0];
      const dz = z - O[2];
      return [c * dx - s * dz, y - O[1], s * dx + c * dz];
    };
    // its voxels (for the parts with none inside their bounds: the nearest)
    // (its owner's solids, indexed once a world: a city's hundred buildings each scanned them all)
    if (!w.ownerIndex) {
      w.ownerIndex = new Map();
      for (let k = 0; k < w.solidCount; k++) {
        const i = w.solids[k];
        const o = w.owner[i];
        const L = w.ownerIndex.get(o);
        if (L) L.push(i);
        else w.ownerIndex.set(o, [i]);
      }
    }
    let own = w.ownerIndex.get(owner);
    if (!own) {
      // (a solid put in after the index was made: its own found here, and kept)
      own = [];
      for (let k = 0; k < w.solidCount; k++) {
        const i = w.solids[k];
        if (w.owner[i] === owner) own.push(i);
      }
      w.ownerIndex.set(owner, own);
    }
    if (!own.length) for (let i = 0; i < w.N; i++) if (w.mat[i] && w.owner[i] === owner) own.push(i);
    this.own = own;
    const ownL = own.map((i) => toL(...w.center(...w.coords(i))));
    const e = h * 0.55;
    const B = this.parts;
    const byId = B.list;
    for (const p of byId) {
      if (p.follow != null) continue;
      const b = B.bounds(p);
      const mn = [b.min.x - e, b.min.y - e, b.min.z - e];
      const mx = [b.max.x + e, b.max.y + e, b.max.z + e];
      // its bounds in the world, as cells
      let lo = [Infinity, Infinity, Infinity];
      let hi = [-Infinity, -Infinity, -Infinity];
      for (const X of [mn[0], mx[0]]) for (const Y of [mn[1], mx[1]]) for (const Z of [mn[2], mx[2]]) {
        const q = toW(X, Y, Z);
        lo = lo.map((v, k) => Math.min(v, q[k]));
        hi = hi.map((v, k) => Math.max(v, q[k]));
      }
      const cells = [];
      const x0 = Math.max(0, Math.floor(lo[0] / h)), x1 = Math.min(w.nx - 1, Math.floor(hi[0] / h));
      const y0 = Math.max(0, Math.floor(lo[1] / h)), y1 = Math.min(w.ny - 1, Math.floor(hi[1] / h));
      const z0 = Math.max(0, Math.floor(lo[2] / h)), z1 = Math.min(w.nz - 1, Math.floor(hi[2] / h));
      if ((x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1) < 400000)
        for (let z = z0; z <= z1; z++)
          for (let y = y0; y <= y1; y++)
            for (let x = x0; x <= x1; x++) {
              const i = w.idx(x, y, z);
              if (!w.mat[i] || w.owner[i] !== owner) continue;
              const l = toL((x + 0.5) * h, (y + 0.5) * h, (z + 0.5) * h);
              if (l[0] < mn[0] || l[0] > mx[0] || l[1] < mn[1] || l[1] > mx[1] || l[2] < mn[2] || l[2] > mx[2]) continue;
              cells.push(i);
            }
      if (!cells.length && ownL.length) {
        // none under it (thinner than a voxel, or out past them): the nearest of its object's
        const cx = (b.min.x + b.max.x) / 2, cy = (b.min.y + b.max.y) / 2, cz = (b.min.z + b.max.z) / 2;
        let best = -1;
        let bd = Infinity;
        for (let k = 0; k < ownL.length; k++) {
          const d = (ownL[k][0] - cx) ** 2 + (ownL[k][1] - cy) ** 2 + (ownL[k][2] - cz) ** 2;
          if (d < bd) {
            bd = d;
            best = k;
          }
        }
        if (best >= 0) cells.push(own[best]);
      }
      p.cells = Int32Array.from(cells);
      p.mat0 = Uint8Array.from(cells, (i) => w.mat[i]);
      p.burns = p.mat0.some(isCombustible);
    }
    for (const p of byId) if (p.follow != null) p.lead = byId[p.follow];
    this.owner = owner;
    this.bound = true;
    this.hideOwn(true);
  }

  /** Hide (or show) the voxels of the parts still standing. */
  hideOwn(hide) {
    const w = this.world;
    if (!w) return;
    for (const p of this.parts.list) {
      if (!p.cells || p.state.gone) continue;
      for (let k = 0; k < p.cells.length; k++) {
        const i = p.cells[k];
        if (w.mat[i] !== p.mat0[k] || w.owner[i] !== this.owner) continue;
        if (w.doorTag?.[i]) continue; // (a door is drawn by render/doors.js)
        if (hide) w.flags[i] |= F_HIDDEN;
        else w.flags[i] &= ~F_HIDDEN;
      }
    }
    w.geomVersion++;
  }

  // ------------------------------------------------------------ following the simulation

  /**
   * A part's voxels can not have changed since it was last measured: the world's geometry the same
   * and none of the simulation's blocks over them awake since (sim/activity.js w.blockStir: what is
   * asleep keeps its state; a frozen place's world is not stepped at all). A world never stepped: always measured. Notes the world's stamps for the measure that follows if not.
   */
  unchanged(p, w) {
    const gv = w.geomVersion;
    const stamp = w.actStamp ?? 0;
    const stir = w.blockStir;
    let same = p.seenGv === gv;
    if (same && this.frozen) {
      // (a place you are not in, render/scenery.js: its world is not stepped; only a change of its voxels)
    } else if (same && stir) {
      const dim = w.blockDim;
      if (p.blocksOf !== stir) {
        // (the blocks its voxels are in; again if the blocks change)
        const V = 2 * AB;
        const set = new Set();
        for (let k = 0; k < p.cells.length; k++) {
          const i = p.cells[k];
          const x = i % w.nx, yz = (i - x) / w.nx, y = yz % w.ny, z = (yz - y) / w.ny;
          set.add(((x / V) | 0) + dim[0] * (((y / V) | 0) + dim[1] * ((z / V) | 0)));
        }
        p.blocks = Int32Array.from(set);
        p.blocksOf = stir;
      }
      const seen = p.seenStamp;
      for (let k = 0; k < p.blocks.length; k++)
        if (stir[p.blocks[k]] > seen) {
          same = false;
          break;
        }
    } else same = false; // (a world never stepped: as it is set, every time)
    p.seenGv = gv;
    p.seenStamp = stamp;
    return same;
  }

  /** A part's state from its voxels now: { alive share, char, glow }. */
  measure(p) {
    const w = this.world;
    let alive = 0;
    let ch = 0;
    let gl = 0;
    let soot = 0;
    for (let k = 0; k < p.cells.length; k++) {
      const i = p.cells[k];
      if (w.mat[i] !== p.mat0[k] || w.owner[i] !== this.owner || w.flags[i] & F_FALLING) continue;
      alive++;
      ch += w.char[i];
      const T = w.temp[i];
      if (T > 480) gl += Math.min(1, (T - 480) / 520);
      soot += Math.min(1, Math.max(0, (w.tmax[i] * TMAX_STEP - 160) / 450));
    }
    const n = p.cells.length;
    if (!alive) return { share: 0, char: 1, glow: 0 };
    return { share: alive / n, char: Math.max(ch / alive, (soot / alive) * 0.75), glow: p.burns ? gl / alive : (gl / alive) * 0.6 };
  }

  update(dt = 0) {
    if (!this.parts) return;
    this.updateLod();
    if (!this.world || !this.bound) return;
    this.check -= dt;
    if (this.check > 0) return;
    this.check = 0.25;
    this.refresh();
    if (this.collapse > 0) {
      this.collapse -= 0.25;
      this.sweepFalling();
    }
  }

  /** Bring every part up to its voxels. */
  refresh() {
    const list = this.parts.list;
    let changed = false;
    const dirty = new Set();
    const w = this.world;
    for (const p of list) {
      if (p.state.gone) continue;
      let st;
      if (p.lead) {
        if (p.lead.state.gone) st = { share: 0, char: 1, glow: 0 };
        else st = { share: 1, char: p.lead.state.char, glow: p.lead.state.glow };
      } else if (p.cells?.length) {
        // (its voxels as they were when it was last measured: nothing to do; a village's thousands
        // of parts over its voxels were measured four times a second, burning or not)
        if (this.unchanged(p, w)) continue;
        st = this.measure(p);
      } else continue;
      const n = p.lead ? 1 : p.cells.length;
      if (st.share < 0.5 || (n === 1 && st.share === 0)) {
        this.remove(p);
        dirty.add(p.mesh);
        changed = true;
        continue;
      }
      if (Math.abs(st.char - p.state.char) > 0.03 || Math.abs(st.glow - p.state.glow) > 0.04) {
        p.state.char = st.char;
        p.state.glow = st.glow;
        this.paint(p);
        dirty.add(p.mesh);
      }
    }
    for (const m of dirty) {
      if (m.isInstancedMesh) {
        m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
        m.geometry.attributes.aGlow.needsUpdate = true;
      } else {
        m.geometry.attributes.position.needsUpdate = true;
        m.geometry.attributes.color.needsUpdate = true;
        m.geometry.attributes.aGlow.needsUpdate = true;
      }
    }
    if (changed) {
      this.world.geomVersion++;
      this.collapse = 20;
      this.sweepFalling();
    }
  }

  /** Its colour (tint darkened by char) and glow. */
  paint(p) {
    const glow = Math.max(p.lit ?? 0, p.state.glow);
    const c = new THREE.Color(p.tint[0], p.tint[1], p.tint[2]).lerp(CHAR, Math.min(1, p.state.char * 1.05));
    if (p.inst) {
      p.mesh.setColorAt(p.slot, c);
      p.mesh.geometry.attributes.aGlow.setX(p.slot, glow);
      return;
    }
    const C = p.mesh.geometry.attributes.color;
    const G = p.mesh.geometry.attributes.aGlow;
    const [a, n] = p.range;
    for (let v = a; v < a + n; v++) {
      C.setXYZ(v, c.r, c.g, c.b);
      G.setX(v, glow);
    }
  }

  /** A part gone: out of its mesh; what is left of its voxels shows as voxels. */
  remove(p) {
    p.state.gone = true;
    this.stats.gone++;
    if (p.inst) {
      p.mesh.setMatrixAt(p.slot, new THREE.Matrix4().makeScale(0, 0, 0));
    } else {
      const P = p.mesh.geometry.attributes.position;
      const [a, n] = p.range;
      P.array.fill(0, a * 3, (a + n) * 3);
    }
    const w = this.world;
    if (p.cells) for (const i of p.cells) if (w.mat[i] && w.owner[i] === this.owner) w.flags[i] &= ~F_HIDDEN;
  }

  /** Its voxels that are falling (a wall coming down, a roof caving in) are shown as voxels. */
  sweepFalling() {
    const w = this.world;
    for (let k = 0; k < w.solidCount; k++) {
      const i = w.solids[k];
      if (w.owner[i] === this.owner && (w.flags[i] & (F_FALLING | F_HIDDEN)) === (F_FALLING | F_HIDDEN)) w.flags[i] &= ~F_HIDDEN;
    }
  }

  // ------------------------------------------------------------ level of detail

  /** Its centre and radius in the world's frame (the group is placed at pr.p, turned by heading). */
  sphere() {
    if (!this._sph) {
      const c = this.box.getCenter(new THREE.Vector3());
      const { p, c: cs, s } = this.frame();
      this._sph = { x: p[0] + cs * c.x + s * c.z, y: p[1] + c.y, z: p[2] - s * c.x + cs * c.z, r: this.box.getSize(new THREE.Vector3()).length() / 2 };
    }
    return this._sph;
  }

  updateLod() {
    if (!this.flagsSet) {
      // (render/props.js turns every mesh's shadow on as it places it: the detail's off again)
      this.flagsSet = true;
      for (const m of this.meshes) m.castShadow = !m.userData.detail;
    }
    const S = this.sphere();
    const lv = lod.level(this.lodState, S.x, S.y, S.z, S.r, VILLAGE_LOD);
    this.setLevel(lv);
  }

  setLevel(lv) {
    if (lv === this.level) return;
    const was = this.level;
    this.level = lv;
    for (const m of this.meshes) {
      m.visible = lv < 2 && !(m.userData.detail && lv >= 1);
      m.castShadow = !m.userData.detail;
    }
    // the voxels themselves far away; hidden again coming near
    if (lv === 2 && was < 2) this.hideOwn(false);
    if (lv < 2 && was === 2) this.hideOwn(true);
  }
}
