import * as THREE from 'three';
import { addCloudShadow } from './clouds.js';
import { MATERIALS, MAT } from '../sim/materials.js';
import { F_LIQUID, F_BURNING, F_HIDDEN } from '../sim/world.js';
import { addPatterns, PATTERN_OF_MAT, PATTERN_UNIFORMS } from './patterns.js';
import { blackbody, heatmap } from './colors.js';
import { HEAT_KIND, TINT_FROM, heatTint, GLOW_EPS, GLOW_OX } from './heatColor.js';
import { addUnderwater, topUnderCanopy } from './waterSurface.js';
import { AB } from '../sim/activity.js';
import { patchShader } from './shaderPatch.js';
import { cullDynamic } from './culling.js';
import { thinCell, sheetAt, thinTwo } from './thinVoxels.js';

const TC = { s: [1, 1, 1], o: [0, 0, 0], axis: -1, torn: false };

/**
 * Renders the surface voxels of the world as one InstancedMesh. Geometry is
 * rebuilt when the world's geomVersion changes; colours/glow every frame.
 */
export class VoxelRenderer {
  constructor(scene) {
    this.scene = scene;
    this.mesh = null;
    this.capacity = 0;
    this.visible = new Int32Array(0);
    this.count = 0;
    this.version = -1;
    this.cut = 1; // section cut along z (0..1, 1 = no cut)
    this.mode = 'realistic';
    this.showGround = true;
    this.geometry = new THREE.BoxGeometry(1, 1, 1);
    this.material = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.0 });
    patchShader(this.material, 'voxels:28', (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 aGlow;\nattribute float aWet;\nvarying vec3 vGlow;\nvarying vec3 vUwW;\nvarying float vWet;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;\nvWet = aWet;\nvUwW = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vGlow;\nvarying vec3 vUwW;\nvarying float vWet;')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.2, vWet); // wet: a sheen (the rain, a hose)')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vGlow;');
      addPatterns(shader, true); // limestone blocks, ossuary walls...
      addCloudShadow(shader); // the clouds' shadows (render/clouds.js)
      addUnderwater(shader, 'vUwW', { voxels: true }); // the sea floor: seen through the water (render/waterSurface.js)
    });
    this.matrix = new THREE.Matrix4();
  }

  setWorld(world) {
    this.world = world;
    this.version = -1;
  }

  ensureCapacity(n) {
    if (n <= this.capacity && this.mesh) return;
    const cap = Math.ceil(n * 1.3) + 256;
    if (this.mesh) {
      this.scene.remove(this.mesh);
      this.mesh.dispose();
    }
    const geo = this.geometry.clone();
    this.glowAttr = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    this.glowAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aGlow', this.glowAttr);
    this.patAttr = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1);
    geo.setAttribute('aPat', this.patAttr);
    this.wetAttr = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1);
    this.wetAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aWet', this.wetAttr);
    this.mesh = new THREE.InstancedMesh(geo, this.material, cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    cullDynamic(this.mesh, { pad: 0.05 }); // (the loose voxels as they fall: the sphere round them, render/culling.js)
    this.scene.add(this.mesh);
    this.capacity = cap;
    this.visible = new Int32Array(cap);
  }

  /** What the water seen through depends on (the ice over it): rebuilt when it changes. */
  waterKeyOf(w) {
    return this.seeThroughWater || w.waterApart ? `w${w.ice?.version ?? -1}` : '';
  }

  rebuild() {
    const w = this.world;
    const { nx, ny, nz, mat, h, flags } = w;
    const nxy = nx * ny;
    const cutZ = this.cut >= 1 ? nz : Math.max(1, Math.round(this.cut * nz));
    if (w.listDirty) w.rebuildLists();
    // water seen through (render/waterMirror.js): under the surface of ponds and rivers
    // (render/waterSurface.js) its voxels are not drawn, the bed and the banks are; in a lined path's band on every tier
    const top = drawnWaterTops(w, this.seeThroughWater);
    const water = MAT.water;
    // (a neighbour drawn by its own mesh, its voxel hidden: open, the face against it drawn. Taken for solid, the turf
    // under a park's shrub or flower bed was left out, and the soil under it, and the lawn showed the sky through a hole
    // the shape of the plant's bottom voxels: WP-PARKS4)
    const gone = (j) => !mat[j] || flags[j] & F_HIDDEN;
    const open = (j, c, yy) => gone(j) || (mat[j] === water && yy >= top[c]);
    this.waterKey = this.waterKeyOf(w);
    const solids = w.solids;
    const n = w.solidCount;
    // (a sheet, a voxel thinner than its cell, drawn at its thickness: render/thinVoxels.js, FEAT-363 stage 3)
    const thin = w.dens ? (j) => sheetAt(w, j) && !!thinCell(w, j, TC) : null;
    this.ensureCapacity(n);
    const vis = this.visible;
    let c = 0;
    for (let k = 0; k < n; k++) {
      const i = solids[k];
      const x = i % nx;
      const r = (i - x) / nx;
      const y = r % ny;
      const z = (r - y) / ny;
      if (z >= cutZ) continue;
      if (y === 0 && !this.showGround) continue;
      if (flags[i] & F_HIDDEN || w.drawnApart?.[i]) continue; // drawn by its own mesh (a path's lining: render/pathLinings.js)
      const edge = z === cutZ - 1 || x === 0 || x === nx - 1 || z === 0 || z === nz - 1 || y === ny - 1;
      let exposed;
      if (top) {
        const c = x + nx * z;
        if (mat[i] === water && y >= top[c]) continue; // the water's surface is drawn instead
        exposed = edge || open(i - 1, c - 1, y) || open(i + 1, c + 1, y) || open(i + nx, c, y + 1) || (y > 0 && open(i - nx, c, y - 1)) || open(i - nxy, c - nx, y) || open(i + nxy, c + nx, y);
      } else exposed = edge || gone(i - 1) || gone(i + 1) || gone(i + nx) || (y > 0 && gone(i - nx)) || gone(i - nxy) || gone(i + nxy);
      // (beside a sheet drawn at its thickness, render/thinVoxels.js: its face shows round it)
      if (!exposed && thin) exposed = thin(i - 1) || thin(i + 1) || thin(i + nx) || (y > 0 && thin(i - nx)) || thin(i - nxy) || thin(i + nxy);
      if (!exposed) continue;
      vis[c++] = i;
      // (four stud walls meeting in one cell: its second box a second instance, next to its first; WP-STUDS6)
      if (thin && thinTwo(w, i)) vis[c++] = i;
    }
    if (c > this.capacity) {
      this.ensureCapacity(c);
      return this.rebuild();
    }
    this.count = c;
    const m = this.matrix;
    const arr = this.mesh.instanceMatrix.array;
    const pat = this.patAttr.array;
    for (let k = 0; k < c; k++) {
      const i = vis[k];
      const x = i % nx;
      const r = (i - x) / nx;
      const y = r % ny;
      const z = (r - y) / ny;
      const T = thin && thinCell(w, i, TC);
      if (T) {
        // (a cross's second instance: its second box; WP-STUDS6)
        const two = T.two && k > 0 && vis[k - 1] === i;
        const S = two ? T.s2 : T.s, O = two ? T.o2 : T.o, R = T.R;
        const px = (x + 0.5 + O[0]) * h, py = (y + 0.5 + O[1]) * h, pz = (z + 0.5 + O[2]) * h;
        // (a lifted lump's cell put back turned: its box turned with it, R world from local; WP-STUDS6)
        if (R) m.set(R[0] * S[0] * h, R[1] * S[1] * h, R[2] * S[2] * h, px, R[3] * S[0] * h, R[4] * S[1] * h, R[5] * S[2] * h, py, R[6] * S[0] * h, R[7] * S[1] * h, R[8] * S[2] * h, pz, 0, 0, 0, 1);
        else {
          m.makeScale(h * S[0], h * S[1], h * S[2]);
          m.setPosition(px, py, pz);
        }
      } else {
        m.makeScale(h, h, h);
        m.setPosition((x + 0.5) * h, (y + 0.5) * h, (z + 0.5) * h);
      }
      m.toArray(arr, k * 16);
      pat[k] = PATTERN_OF_MAT[mat[i]];
    }
    this.patAttr.needsUpdate = true;
    this.mesh.count = c;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.version = w.geomVersion;
  }

  update(time) {
    const w = this.world;
    if (!w) return;
    if (this.version !== w.geomVersion || this.waterKey !== this.waterKeyOf(w)) this.rebuild();
    PATTERN_UNIFORMS.uPatOn.value = this.mode === 'thermal' ? 0 : 1;
    const col = this.mesh.instanceColor.array;
    const glow = this.glowAttr.array;
    const vis = this.visible;
    const wet = this.wetAttr.array;
    // (only the voxels of the awake blocks shaded again, sim/activity.js: a sleeping one is as it
    // was; all of them after a rebuild or a change of mode. And sent to the GPU only if any
    // changed: the three buffers of every voxel went up every frame)
    const act = w.blockAct;
    const full = !act || !w.blockDim || this.shadedVersion !== this.version || this.shadedMode !== this.mode || !(w.asleep > 0);
    const [bx, by] = w.blockDim ?? [0, 0];
    const V = 2 * AB;
    const { nx, ny } = w;
    let changed = full;
    for (let k = 0; k < this.count; k++) {
      const i = vis[k];
      if (!full) {
        const x = i % nx;
        const rr = (i - x) / nx;
        const y = rr % ny;
        if (!act[((x / V) | 0) + bx * (((y / V) | 0) + by * (((rr - y) / ny / V) | 0))]) continue;
      }
      const o = k * 3;
      const c0 = col[o], c1 = col[o + 1], c2 = col[o + 2], g0 = glow[o], g1 = glow[o + 1], g2 = glow[o + 2], w0 = wet[k];
      shadeVoxel(w, i, time, this.mode, col, glow, o);
      wet[k] = SHADE_OUT.wet;
      if (!changed && (col[o] !== c0 || col[o + 1] !== c1 || col[o + 2] !== c2 || glow[o] !== g0 || glow[o + 1] !== g1 || glow[o + 2] !== g2 || wet[k] !== w0)) changed = true;
    }
    this.shadedVersion = this.version;
    this.shadedMode = this.mode;
    if (!changed) return;
    this.wetAttr.needsUpdate = true;
    this.mesh.instanceColor.needsUpdate = true;
    this.glowAttr.needsUpdate = true;
  }

  /** Map a raycast instance id back to a voxel index. */
  voxelOfInstance(id) {
    return id >= 0 && id < this.count ? this.visible[id] : -1;
  }
}

/**
 * The water's tops the voxels and the smooth surface leave out (the water's sheet, render/waterSurface.js, its
 * surface): every column's where the water is seen through, else only a lined path's (world.waterApart,
 * render/pathLinings.js: its voxels drew their sides along the lining's walls), ny elsewhere; null: none left out.
 */
export function drawnWaterTops(w, seeThrough) {
  if (seeThrough) return waterTops(w);
  const wa = w.waterApart;
  if (!wa || !wa.some((v) => v)) return null;
  const top = waterTops(w);
  for (let c = 0; c < top.length; c++) if (!wa[c]) top[c] = w.ny;
  return top;
}

/**
 * Per column, the lowest layer of the water open to the sky (the run of water down from the
 * column's top, where its top is water and not frozen: what render/waterSurface.js draws the
 * surface of; under a tree's crown reaching over it too, waterSurface.js topUnderCanopy); ny where there is none.
 */
export function waterTops(w) {
  const { nx, ny, nz, mat, colTop, ice } = w;
  const water = MAT.water;
  const top = new Int16Array(nx * nz).fill(ny);
  for (let cz = 0; cz < nz; cz++)
    for (let cx = 0; cx < nx; cx++) {
      const c = cx + nx * cz;
      let y = colTop[c];
      if (y < 0) continue;
      if (mat[cx + nx * (y + ny * cz)] !== water) y = topUnderCanopy(w, cx, cz);
      if (y < 0 || mat[cx + nx * (y + ny * cz)] !== water) continue;
      if (ice && ice.thick[c] > 0.003) continue;
      while (y > 0 && mat[cx + nx * (y - 1 + ny * cz)] === water) y--;
      top[c] = y;
    }
  return top;
}

const tmp = [0, 0, 0];
const tmp4 = [0, 0, 0, 0];
/** What shadeVoxel found besides the colour: how wet the surface is (0..1, its sheen). */
export const SHADE_OUT = { wet: 0 };

/**
 * Colour (linear RGB) and emitted glow of voxel i, written to col/glow at offset o.
 * Shared by the voxel and the smooth surface renderers.
 */
export function shadeVoxel(w, i, time, mode, col, glow, o) {
  const { mat, temp, skin, char, flags, moist, tint, melt, waterIn, coat, tmax } = w;
  const mt = mat[i];
  const M = MATERIALS[mt];
  const T = skin[i] > temp[i] ? skin[i] : temp[i];
  if (mode === 'thermal') {
    heatmap(T, tmp);
    col[o] = tmp[0] * 0.35;
    col[o + 1] = tmp[1] * 0.35;
    col[o + 2] = tmp[2] * 0.35;
    glow[o] = tmp[0] * 0.75;
    glow[o + 1] = tmp[1] * 0.75;
    glow[o + 2] = tmp[2] * 0.75;
    return;
  }
  let r = tint[i * 3] / 255;
  let g = tint[i * 3 + 1] / 255;
  let b = tint[i * 3 + 2] / 255;
  const f = flags[i];
  let crust = false;
  if (f & F_LIQUID && M.liquidColor) {
    r = M.liquidColor[0];
    g = M.liquidColor[1];
    b = M.liquidColor[2];
    // lava open to the air crusts over: dark rock glowing dull red, bright where the crust
    // cracks (the cracks shift slowly as the flow moves under it)
    if (M.crust && !mat[i + w.nx]) {
      const k = (((i * 2654435761) >>> 0) % 1000) / 1000;
      const crack = ((k * 7.3 + time * 0.08 + Math.sin(time * 0.5 + k * 40) * 0.05) % 1) < 0.24;
      if (!crack) {
        crust = true;
        r = 0.11 + 0.04 * k;
        g = 0.085 + 0.02 * k;
        b = 0.075;
      }
    }
  } else if (melt[i] > 0 && M.liquidColor) {
    const t = melt[i] * 0.6;
    r += (M.liquidColor[0] - r) * t;
    g += (M.liquidColor[1] - g) * t;
    b += (M.liquidColor[2] - b) * t;
  }
  // paint: intact (tint) -> yellowed/browned -> blistered and mottled -> peeled (bare wall)
  const pt = w.paint[i];
  if (pt === 1) {
    const n = 0.9 + 0.2 * ((i * 2654435761) % 1000) / 1000;
    r = M.color[0] * n;
    g = M.color[1] * n;
    b = M.color[2] * n;
  } else if (pt > 1 && pt < 250) {
    const d = 1 - pt / 255;
    r += (0.55 - r) * d * 0.8;
    g += (0.4 - g) * d * 0.8;
    b += (0.22 - b) * d * 0.8;
    if (pt < 128) {
      const m = 0.75 + 0.25 * (((i * 40503) % 997) / 997); // blisters
      r *= m;
      g *= m;
      b *= m;
    }
  }
  // heat tint that stays: temper colours, tarnish, scorching (render/heatColor.js)
  const hk = HEAT_KIND[mt];
  if (hk !== 0 && tmax !== undefined && pt <= 1 && !(f & F_LIQUID) && tmax[i] > TINT_FROM[hk]) {
    heatTint(hk, tmax[i], tmp4);
    const s = tmp4[3];
    r += (tmp4[0] - r) * s;
    g += (tmp4[1] - g) * s;
    b += (tmp4[2] - b) * s;
  }
  const ch = char[i] * 0.92;
  if (ch > 0) {
    const cc = M.charColor;
    r += (cc[0] - r) * ch;
    g += (cc[1] - g) * ch;
    b += (cc[2] - b) * ch;
  }
  // wet surfaces look darker: being rained on / sprayed, or soaked above their normal moisture
  // (wetFrom: a living sward holds its water in the blade, not on it: grass at 0.7 is not wet; it
  // read as a glossy blue sheet of water on the armour range)
  let wet = (moist[i] - Math.max(M.moisture, M.wetFrom ?? 0)) / (0.25 * M.maxMoisture + 0.02);
  if (waterIn[i] > 0 && wet < 0.7) wet = 0.7;
  SHADE_OUT.wet = mode === 'thermal' || wet <= 0 ? 0 : wet > 1 ? 1 : wet;
  if (wet > 0) {
    const d = 1 - 0.38 * Math.min(1, wet);
    r *= d;
    g *= d;
    b *= d;
  }
  // mud (sim/mud.js): the ground's top, a wet dark brown, glossy
  const MD = w.mud;
  if (MD) {
    const nx = w.nx;
    const c = (i % nx) + nx * Math.floor(i / (nx * w.ny));
    const m = MD.top[c] === i ? MD.m[c] : 0;
    if (m > 0.02) {
      const k = Math.min(1, m) * 0.75;
      r += (0.3 - r) * k;
      g += (0.22 - g) * k;
      b += (0.14 - b) * k;
      if (SHADE_OUT.wet < m) SHADE_OUT.wet = Math.min(1, m);
    }
  }
  // foam / powder blanket
  const ct = coat[i];
  if (ct > 0.02) {
    const c = Math.min(1, ct) * 0.85;
    r += (0.95 - r) * c;
    g += (0.95 - g) * c;
    b += (0.92 - b) * c;
  }
  col[o] = r * r; // tint is sRGB-ish, convert to linear
  col[o + 1] = g * g;
  col[o + 2] = b * b;
  blackbody(crust ? Math.min(T, 560 + (T - 1100) * 0.8) : T, tmp);
  // bright metal glows less than oxidised steel or stone at the same temperature
  let gl = GLOW_EPS[mt] + GLOW_OX[mt] * char[i];
  if (f & F_BURNING) gl *= 1.15 + 0.25 * Math.sin(time * 13 + i * 0.37);
  glow[o] = tmp[0] * gl;
  glow[o + 1] = tmp[1] * gl;
  glow[o + 2] = tmp[2] * gl;
}
