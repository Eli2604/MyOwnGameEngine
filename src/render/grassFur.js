import * as THREE from 'three';
import { MATERIALS } from '../sim/materials.js';
import { F_HIDDEN } from '../sim/world.js';
import { canopyOf, litterAt } from './forestFloor.js';
import { SHAKE_GLSL } from './shakeFx.js';
import { SNOW_MAP } from './snow.js';
import { patchShader } from './shaderPatch.js';
import { alwaysDrawn } from './culling.js';
import { prevTime } from './velocity.js';
import { SPECIES } from '../files/creatures.js';
import { FEATHER_GRASS } from '../sim/featherCoat.js';

/**
 * Grass close up as a fur of fine blades (PLAN3 P): hundreds a square metre, each a thin, tapering,
 * curving blade a few millimetres wide, dark at its root and lit at its tip, the turf hidden under
 * them as real grass hides the soil. Further off the coarser tufts (render/trees.js) and the
 * turf's photograph take over.
 *
 * Patches of blades (2 × 2 m, one geometry, instanced) round the camera: a dense ring close by,
 * a sparser one with wider blades out to ~22 m. The vertex shader places each blade from textures
 * over the ground's columns: where there is grass and its top (uGround: the turf's top, the blades'
 * length: taller in a tall patch), its colour (uGrassCol: the voxel's tint, dried, burnt), the trail
 * trodden into it (uTrail, sim/trails.js: the blades laid over the way walked, paler), and bends it
 * in the wind (gusts rolling across) and round the people pushing through (uPush, sim/undergrowth.js), and parted
 * and laid down round the birds on the ground (uBirds, birdNests: WP-FEATHERS2, a robin no longer hidden in grass
 * taller than it is).
 */

const PATCH = 2;
// [blades per m², blade half-width (m), ring radius (m)]
// (lighter than it could be: a lawn's blades are thousands a square metre; these read as fur at a
// fraction of the cost. Graphics › Grass scales them; the quality governor thins or drops them.)
export const FUR_RINGS = [
  { density: 320, width: 0.0045, radius: 7 },
  { density: 70, width: 0.009, radius: 15 },
];

/**
 * The birds on the ground the close grass parts round (WP-FEATHERS2; rules coats.json feathers.grass): the nearest count
 * of them to the eye within near m, at most maxLength m long (library/models/animal.json SPECIES length × its size), on the
 * ground (not in the air, not perched, not hidden). → [[x, z, r (reach × its length), press], ...] nearest first.
 */
export function birdNests(animals, cam, G = FEATHER_GRASS) {
  if (!cam || !animals?.length) return [];
  const out = [];
  for (const a of animals) {
    const S = SPECIES[a?.species];
    if (S?.kind !== 'bird' || a.air || a.mode === 'air' || a.perch || a.hidden || a.dead || !a.p) continue;
    const len = (S.length ?? 0.3) * (a.size ?? 1);
    if (len > G.maxLength) continue;
    const d = Math.hypot(a.p[0] - cam[0], a.p[2] - cam[2]);
    if (d > G.near) continue;
    out.push({ d, v: [a.p[0], a.p[2], G.reach * len, G.press] });
  }
  out.sort((x, y) => x.d - y.d);
  return out.slice(0, G.count).map((e) => e.v);
}

function rnd(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/**
 * patchGeometry's, kept by its count and seed: the same for every world (a world walked into was 40-90 ms
 * of making them again on the laptop, PLAN3 FU); disposed with a world only on the GPU (sent again when drawn).
 */
const PATCH_GEOS = new Map();
function patchGeometryOf(n, seed) {
  const k = n + '|' + seed;
  return PATCH_GEOS.get(k) ?? PATCH_GEOS.set(k, patchGeometry(n, seed)).get(k);
}

/** A patch of n blades: per vertex its root in the patch, its place along the blade (t), side, seed, lean. */
function patchGeometry(n, seed) {
  const r = rnd(seed);
  const segs = 3;
  const per = (segs + 1) * 2;
  const root = new Float32Array(n * per * 2);
  const blade = new Float32Array(n * per * 4);
  const pos = new Float32Array(n * per * 3);
  const idx = new Uint32Array(n * segs * 6);
  let v = 0, q = 0;
  for (let b = 0; b < n; b++) {
    const x = r() * PATCH, z = r() * PATCH, s = r(), lean = r() * Math.PI * 2;
    const v0 = v;
    for (let k = 0; k <= segs; k++)
      for (const side of [-1, 1]) {
        root[v * 2] = x;
        root[v * 2 + 1] = z;
        blade.set([k / segs, side, s, lean], v * 4);
        pos.set([x, k / segs, z], v * 3);
        v++;
      }
    for (let k = 0; k < segs; k++) {
      const a = v0 + k * 2;
      idx.set([a, a + 1, a + 3, a, a + 3, a + 2], q);
      q += 6;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aRoot', new THREE.BufferAttribute(root, 2));
  g.setAttribute('aBlade', new THREE.BufferAttribute(blade, 4));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(PATCH / 2, 0, PATCH / 2), 1e5);
  return g;
}

const HEAD = `
attribute vec2 aRoot;
attribute vec4 aBlade;
uniform sampler2D uGround, uGrassCol, uTrail;
uniform float uCell, uTime, uWindStr, uBladeW, uRingIn, uRingOut;
uniform float uTimePrev; // (the velocity target's: the wind's time at the last frame, render/velocity.js)
uniform vec2 uWindDir, uGridN;
uniform vec3 uCam;
uniform vec4 uPush[4];
uniform float uPushR[4];
uniform vec4 uBirds[${FEATHER_GRASS.count}];
${SHAKE_GLSL}
uniform vec4 uSeason;
varying vec3 vFur;
uniform sampler2D uSnowMap;
uniform vec2 uSnowMapK;
`;

const VERT = `
vec3 pOrg = vec3(instanceMatrix[3][0], 0.0, instanceMatrix[3][2]);
vec2 wxz = pOrg.xz + aRoot;
ivec2 cell = ivec2(clamp(floor(wxz / uCell), vec2(0.0), uGridN - 1.0));
vec4 G = texelFetch(uGround, cell, 0);
float t = aBlade.x, side = aBlade.y, seed = aBlade.z, la = aBlade.w;
// (only on grass; thinned out towards the ring's edges, so the rings and the tufts beyond blend)
float dc = distance(wxz, uCam.xz);
float keepOut = clamp((uRingOut - dc) / (uRingOut * 0.3), 0.0, 1.0);
float keepIn = uRingIn > 0.0 ? clamp((dc - uRingIn + 1.5) / 3.0, 0.0, 1.0) : 1.0;
float alive = step(0.0, G.r) * step(0.01, G.g) * step(seed, keepOut * keepIn);
// (and shorter towards the ring's outer edge, down to nothing at it: the fur's edge was a bright
// stepped line across the field where the blades stopped at full height)
float L = G.g * (0.5 + 0.5 * fract(seed * 7.131)) * smoothstep(0.0, 1.0, keepOut);
// (under the snow lying, render/snow.js SNOW_MAP: none where it is deeper than a few cm, a few tips through it where thinner)
if (uSnowMapK.y > 0.5) {
  ivec2 sc = clamp(ivec2(wxz * uSnowMapK.x), ivec2(0), textureSize(uSnowMap, 0) - 1);
  float sd = texelFetch(uSnowMap, sc, 0).r;
  if (sd > 0.03 + 0.08 * fract(seed * 3.31)) alive = 0.0;
}
// its own lean, the wind (gusts rolling across the field), the trail it was trodden in, the people pushing
vec2 ld = vec2(cos(la), sin(la)) * (0.15 + 0.45 * fract(seed * 3.71));
float gust = 0.65 + 0.35 * sin(dot(wxz, uWindDir) * 0.45 - uTime * 1.9) + 0.18 * sin(wxz.x * 2.1 + uTime * 3.3) * sin(wxz.y * 1.7 - uTime * 2.7);
vec2 bend = ld + uWindDir * uWindStr * gust * 0.8 + 0.05 * vec2(sin(uTime * 5.0 + seed * 40.0), cos(uTime * 4.3 + seed * 31.0)) * (0.3 + uWindStr);
#ifdef VEL_ON
// (the velocity target, FEAT-339: the wind's bend at the last frame's time; the rest of the bend as standing still)
float velGust = 0.65 + 0.35 * sin(dot(wxz, uWindDir) * 0.45 - uTimePrev * 1.9) + 0.18 * sin(wxz.x * 2.1 + uTimePrev * 3.3) * sin(wxz.y * 1.7 - uTimePrev * 2.7);
vec2 velWD = bend - (ld + uWindDir * uWindStr * velGust * 0.8 + 0.05 * vec2(sin(uTimePrev * 5.0 + seed * 40.0), cos(uTimePrev * 4.3 + seed * 31.0)) * (0.3 + uWindStr));
#endif
vec4 Tr = texelFetch(uTrail, cell, 0);
float press = Tr.r;
float tdir = Tr.g * 6.2831853;
bend = mix(bend, vec2(sin(tdir), cos(tdir)) * 1.6 + ld * 0.3, clamp(press * 1.3, 0.0, 1.0));
#ifdef VEL_ON
velWD *= 1.0 - clamp(press * 1.3, 0.0, 1.0);
#endif
for (int k = 0; k < 4; k++) {
  vec4 P = uPush[k];
  if (P.w == 0.0) continue;
  vec2 pd = wxz - P.xz;
  float pl = length(pd) + 1e-4;
  bend += pd / pl * P.w * 3.0 * (1.0 - smoothstep(0.15, uPushR[k], pl));
}
// (the birds on the ground: the blades round each parted and laid down, out from it: birdNests)
for (int k = 0; k < ${FEATHER_GRASS.count}; k++) {
  vec4 Bd = uBirds[k];
  if (Bd.z <= 0.0) continue;
  vec2 bd = wxz - Bd.xy;
  float bdl = length(bd) + 1e-4;
  bend += bd / bdl * Bd.w * 3.0 * (1.0 - smoothstep(${FEATHER_GRASS.inner.toFixed(3)} * Bd.z, Bd.z, bdl));
}
// (and the shake field's: a rotor's wash, a jet's wake, a blast flattening it out; the ground's tremble: render/shakeFx.js)
{
  bend += shkLean(wxz) * 2.2;
  bend += vec2(sin(uShkTime * 41.0 + seed * 40.0), cos(uShkTime * 37.0 + seed * 31.0)) * shkTrem(wxz) * 25.0;
}
float bl = length(bend);
vec2 hd = bl > 1e-4 ? bend / bl : vec2(1.0, 0.0);
float ang = min(1.45, bl) * t;        // (bends more along its length)
float pk = clamp(press * 1.4, 0.0, 1.0);
// (gone to mud, sim/mud.js: the blades beaten down into it, few left standing)
float mk = Tr.b;
float Lp = L * (1.0 - 0.3 * pk) * (1.0 - 0.7 * mk);
if (fract(seed * 17.3) < mk * 0.6) alive = 0.0;
float hgt = Lp * t * cos(ang * (0.7 + 0.45 * pk));
vec2 off = hd * Lp * t * sin(ang * (0.8 + 0.3 * pk));
vec2 face = vec2(-sin(la), cos(la));
float w = uBladeW * (1.0 - 0.88 * t);
vec3 transformed = vec3(aRoot.x + off.x + face.x * w * side, G.r + hgt, aRoot.y + off.y + face.y * w * side);
// its colour: dark at the root (in the shade of the others), the turf's tint towards the tip, each
// blade its own; some dry; the season; trodden, paler (the undersides up)
vec3 tip = texelFetch(uGrassCol, cell, 0).rgb * (0.85 + 0.35 * fract(seed * 13.7));
tip = mix(tip, vec3(0.78, 0.7, 0.42), step(0.94, fract(seed * 29.3)));
tip = mix(tip, uSeason.rgb, uSeason.a * (0.7 + 0.3 * fract(seed * 5.3)));
vec3 root = tip * vec3(0.5, 0.56, 0.45);
vFur = mix(root, tip * 1.3, smoothstep(0.0, 0.8, t));
vFur = mix(vFur, vec3(0.7, 0.74, 0.48), 0.65 * pk * (0.4 + 0.6 * t));
vFur = mix(vFur, vec3(0.26, 0.19, 0.12), 0.75 * mk * (1.0 - 0.5 * t));
if (alive < 0.5) transformed = vec3(aRoot.x, -1000.0, aRoot.y);
#ifdef VEL_ON
// (the blade as the last frame's wind bent it: the velocity's previous position)
{
  vec2 bp = bend - velWD;
  float blp = length(bp);
  vec2 hdp = blp > 1e-4 ? bp / blp : vec2(1.0, 0.0);
  float angp = min(1.45, blp) * t;
  float hgtp = Lp * t * cos(angp * (0.7 + 0.45 * pk));
  vec2 offp = hdp * Lp * t * sin(angp * (0.8 + 0.3 * pk));
  velPrev = transformed + vec3(offp.x - off.x, hgtp - hgt, offp.y - off.y);
  velBase = transformed;
}
#endif
`;

export class GrassFur {
  constructor(parent, shared) {
    this.parent = parent;
    this.shared = shared; // (the trees' wind and push uniforms: render/trees.js windU)
    this.meshes = [];
    this.world = null;
    this.enabled = true;
    this.scale = 1; // (the graphics setting: the blades' density)
    this.U = {
      uGround: { value: null }, uGrassCol: { value: null }, uTrail: { value: null },
      uCell: { value: 0.25 }, uGridN: { value: new THREE.Vector2(1, 1) }, uCam: { value: new THREE.Vector3() },
      uSeason: { value: new THREE.Vector4(0, 0, 0, 0) },
      uBirds: { value: Array.from({ length: FEATHER_GRASS.count }, () => new THREE.Vector4()) },
    };
  }

  dispose() {
    for (const m of this.meshes) {
      this.parent.remove(m);
      m.geometry.dispose();
      m.material.dispose();
    }
    this.meshes = [];
    for (const k of ['uGround', 'uGrassCol', 'uTrail']) {
      this.U[k].value?.dispose();
      this.U[k].value = null;
    }
    for (const K of this.kept?.values() ?? []) for (const t of K.tex) t?.dispose();
    this.kept?.clear();
    this.ground = null;
  }

  setWorld(w) {
    // (the grid of the world left kept, with its textures, a few worlds: a walk back over a border is not a scan
    // of its ground again (11-17 ms in the crossing's frame); the blades' meshes and their program kept across
    // worlds, their textures the world's; PLAN3 GF)
    const U = this.U;
    if (this.world && this.world !== w && this.ground && U.uGround.value) {
      this.kept ??= new Map();
      this.kept.delete(this.world);
      this.kept.set(this.world, { ground: this.ground, col: this.col, trail: this.trail, patchHas: this.patchHas, pnx: this.pnx, tex: [U.uGround.value, U.uGrassCol.value, U.uTrail.value], geomSeen: this.geomSeen, trailSeen: this.trailSeen, mudSeen: this.mudSeen, trailCells: this.trailCells, scanT: this.scanT });
      while (this.kept.size > 3) {
        const [w0, K0] = this.kept.entries().next().value;
        this.kept.delete(w0);
        for (const t of K0.tex) t?.dispose();
      }
    } else for (const k of ['uGround', 'uGrassCol', 'uTrail']) U[k].value?.dispose();
    U.uGround.value = U.uGrassCol.value = U.uTrail.value = null;
    this.ground = null;
    this.world = w;
    this.patches = null;
    this.lastCam = null;
    for (const m of this.meshes) m.count = 0;
    if (!w || !this.enabled) return;
    const nx = w.nx, nz = w.nz;
    const K = this.kept?.get(w);
    if (K) {
      this.kept.delete(w);
      Object.assign(this, { ground: K.ground, col: K.col, trail: K.trail, patchHas: K.patchHas, pnx: K.pnx, trailSeen: K.trailSeen, mudSeen: K.mudSeen, trailCells: K.trailCells, scanT: K.scanT });
      [U.uGround.value, U.uGrassCol.value, U.uTrail.value] = K.tex;
      this.geomSeen = K.geomSeen;
    } else {
      this.ground = new Float32Array(nx * nz * 4);
      this.col = new Uint8Array(nx * nz * 4);
      this.trail = new Uint8Array(nx * nz * 4);
      if (!this.scanGround()) {
        this.ground = null;
        return;
      }
      const tex = (data, type) => {
        const t = new THREE.DataTexture(data, nx, nz, THREE.RGBAFormat, type);
        t.magFilter = t.minFilter = THREE.NearestFilter;
        t.needsUpdate = true;
        return t;
      };
      U.uGround.value = tex(this.ground, THREE.FloatType);
      U.uGrassCol.value = tex(this.col, THREE.UnsignedByteType);
      U.uGrassCol.value.colorSpace = THREE.NoColorSpace;
      U.uTrail.value = tex(this.trail, THREE.UnsignedByteType);
      this.geomSeen = w.geomVersion;
      this.trailSeen = -1;
    }
    U.uCell.value = w.h;
    U.uGridN.value.set(nx, nz);
    if (this.meshes.length) return;
    FUR_RINGS.forEach((R, k) => {
      const n = Math.round(R.density * this.scale * PATCH * PATCH);
      const geo = patchGeometryOf(Math.max(1, n), 77 + k);
      const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75, side: THREE.DoubleSide });
      const RU = { uBladeW: { value: R.width }, uRingIn: { value: k ? FUR_RINGS[k - 1].radius : 0 }, uRingOut: { value: R.radius } };
      patchShader(mat, 'grassFur:205', (sh) => {
        Object.assign(sh.uniforms, this.U, RU, SNOW_MAP, {
          uTime: this.shared.uTime, uTimePrev: prevTime(this.shared.uTime), uWindStr: this.shared.uWindStr, uWindDir: this.shared.uWindDir, uPush: this.shared.uPush, uPushR: this.shared.uPushR, uShk: this.shared.uShk, uShkT: this.shared.uShkT, uShkTime: this.shared.uShkTime,
        });
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', '#include <common>\n' + HEAD)
          .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
          .replace('#include <begin_vertex>', VERT);
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vFur;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vFur;');
      });
      mat.customProgramCacheKey = () => 'grass-fur-v4';
      const maxP = Math.ceil(((Math.PI * (R.radius + PATCH * 1.5) ** 2) / (PATCH * PATCH)) * 1.3) + 8;
      const mesh = new THREE.InstancedMesh(geo, mat, maxP);
      mesh.count = 0;
      alwaysDrawn(mesh, "patches laid out round the eye and in front of it by its owner; their heights are the shader's (the ground's texture)");
      mesh.receiveShadow = true;
      mesh.userData.ring = R;
      this.parent.add(mesh);
      this.meshes.push(mesh);
    });
  }

  /** The grass's columns: the turf's top, the blades' length, the colour; and which patches have any. Returns whether there is grass. */
  scanGround() {
    const w = this.world, nx = w.nx, nz = w.nz, h = w.h;
    const G = this.ground, C = this.col;
    G.fill(0);
    for (let j = 0; j < nx * nz; j++) G[j * 4] = -1;
    const grassId = MATERIALS.findIndex((m) => m?.name === 'grass');
    let any = false;
    for (let k = 0; k < w.solidCount; k++) {
      const i = w.solids[k];
      if (w.mat[i] !== grassId) continue;
      const x = i % nx, r = (i - x) / nx, y = r % w.ny, z = (r - y) / w.ny;
      const j = x + nx * z;
      if (!(w.flags[i] & F_HIDDEN)) {
        // the turf (drawn): the blades stand on its top
        if ((y + 1) * h > G[j * 4]) {
          G[j * 4] = (y + 1) * h;
          C[j * 4] = w.tint[i * 3];
          C[j * 4 + 1] = w.tint[i * 3 + 1];
          C[j * 4 + 2] = w.tint[i * 3 + 2];
          C[j * 4 + 3] = 255;
        }
      } else G[j * 4 + 2] += h; // (a tall patch: blades over it)
      any = true;
    }
    if (!any) return false;
    // the blades' length: a lawn's 8–18 cm; a tall patch as tall as its blade voxels
    this.patchHas = new Uint8Array(Math.ceil(nx * h / PATCH) * Math.ceil(nz * h / PATCH));
    this.pnx = Math.ceil(nx * h / PATCH);
    // (under the crowns, render/forestFloor.js: short and sparse in the litter, none where it covers the ground)
    const canopy = canopyOf(w);
    for (let j = 0; j < nx * nz; j++) {
      if (G[j * 4] < 0) continue;
      G[j * 4 + 1] = Math.min(0.9, 0.16 + G[j * 4 + 2] * 0.9);
      const x = j % nx, z = (j - x) / nx;
      const lit = litterAt(canopy, x + 0.5, z + 0.5);
      if (lit > 0.6) {
        G[j * 4] = -1;
        continue;
      }
      G[j * 4 + 1] *= 1 - 0.8 * lit;
      this.patchHas[Math.floor((x * h) / PATCH) + this.pnx * Math.floor((z * h) / PATCH)] = 1;
    }
    return true;
  }

  /** The season's tint (render/trees.js GRASS_SEASON). */
  setSeason(c) {
    this.U.uSeason.value.set(c?.[0] ?? 0, c?.[1] ?? 0, c?.[2] ?? 0, c ? c[3] : 0);
  }

  update(cam) {
    const w = this.world;
    if (!w || !this.meshes.length || !cam || !this.ground) return;
    this.U.uCam.value.set(cam[0], cam[1], cam[2]);
    // the birds on the ground: the grass parted round them (birdNests)
    const nests = birdNests(w.animals, cam);
    this.U.uBirds.value.forEach((v, k) => (nests[k] ? v.set(...nests[k]) : v.set(0, 0, 0, 0)));
    // the grass changed (burnt, torn up by wheels): the columns again (at most every 2 s)
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (w.geomVersion !== this.geomSeen && now - (this.scanT ?? 0) > 2000) {
      this.geomSeen = w.geomVersion;
      this.scanT = now;
      this.scanGround();
      this.U.uGround.value.needsUpdate = true;
      this.U.uGrassCol.value.needsUpdate = true;
    }
    // the trails (sim/trails.js)
    const T = w.trails;
    if (T && T.version !== this.trailSeen) {
      this.trailSeen = T.version;
      const D = this.trail;
      for (const j of this.trailCells ?? []) D[j * 4] = 0;
      this.trailCells = [...T.active];
      for (const j of this.trailCells) {
        D[j * 4] = Math.min(255, T.press[j] * 255);
        D[j * 4 + 1] = ((((T.dir[j] / (Math.PI * 2)) % 1) + 1) % 1) * 255;
      }
      this.U.uTrail.value.needsUpdate = true;
    }
    // the mud (sim/mud.js) in the trail texture's third channel
    const M = w.mud;
    if (M && M.version !== this.mudSeen) {
      this.mudSeen = M.version;
      const D = this.trail;
      for (let j = 0; j < M.m.length && j * 4 < D.length; j++) D[j * 4 + 2] = Math.min(255, M.m[j] * 255);
      this.U.uTrail.value.needsUpdate = true;
    }
    // the patches round the camera, in front of it (again when it has moved a metre or turned)
    const dir = this.camDir ?? [0, 0, -1];
    const turned = !this.lastDir || dir[0] * this.lastDir[0] + dir[2] * this.lastDir[2] < 0.94 * Math.hypot(dir[0], dir[2]) * Math.hypot(this.lastDir[0], this.lastDir[2]);
    if (!turned && this.lastCam && Math.hypot(cam[0] - this.lastCam[0], cam[2] - this.lastCam[2]) < 1 && Math.abs(cam[1] - this.lastCam[1]) < 3) return;
    this.lastCam = cam.slice();
    this.lastDir = dir.slice();
    const dl = Math.hypot(dir[0], dir[2]) || 1;
    const fx = dir[0] / dl, fz = dir[2] / dl;
    const m = new THREE.Matrix4();
    const pnz = this.patchHas.length / this.pnx;
    // (high above the grass, none: it is too fine to see)
    const above = cam[1] - (this.groundNear(cam) ?? cam[1]);
    for (const mesh of this.meshes) {
      const R = mesh.userData.ring.radius;
      const Rin = mesh === this.meshes[0] ? 0 : this.meshes[0].userData.ring.radius - 2;
      let n = 0;
      if (above < R * 0.8) {
        const r = R + PATCH;
        const x0 = Math.max(0, Math.floor((cam[0] - r) / PATCH)), x1 = Math.min(this.pnx - 1, Math.floor((cam[0] + r) / PATCH));
        const z0 = Math.max(0, Math.floor((cam[2] - r) / PATCH)), z1 = Math.min(pnz - 1, Math.floor((cam[2] + r) / PATCH));
        for (let pz = z0; pz <= z1; pz++)
          for (let px = x0; px <= x1; px++) {
            if (!this.patchHas[px + this.pnx * pz]) continue;
            const d = Math.hypot((px + 0.5) * PATCH - cam[0], (pz + 0.5) * PATCH - cam[2]);
            if (d > R + PATCH * 0.75 || d < Rin - PATCH * 0.75) continue;
            // (behind the camera: not drawn; a margin for the field of view's sides and the patch's size)
            if (d > PATCH * 1.5 && ((px + 0.5) * PATCH - cam[0]) * fx + ((pz + 0.5) * PATCH - cam[2]) * fz < -PATCH * 1.2) continue;
            if (n >= mesh.instanceMatrix.count) break;
            m.makeTranslation(px * PATCH, 0, pz * PATCH);
            mesh.setMatrixAt(n++, m);
          }
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /** The turf's top under (or near) the camera. */
  groundNear(cam) {
    const w = this.world;
    const x = Math.floor(cam[0] / w.h), z = Math.floor(cam[2] / w.h);
    if (x < 0 || z < 0 || x >= w.nx || z >= w.nz) return null;
    const y = this.ground[(x + w.nx * z) * 4];
    return y >= 0 ? y : null;
  }
}
