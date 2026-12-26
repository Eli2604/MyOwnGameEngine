import * as THREE from 'three';
import { MATERIALS } from '../sim/materials.js';
import { SNOW_GROUND } from '../sim/snow.js';
import { patchShader } from './shaderPatch.js';
import { cullStatic } from './culling.js';
import { SNOW_LOOK, snowTier, snowFragHead, snowColorGlsl, SNOW_ROUGH_GLSL, snowNormalGlsl, snowSunGlsl, SNOW_SKY_GLSL, pavedMask, roadNear, edgeCells, cellExtras } from './snowLook.js';

/**
 * Draws the snow lying in the scene (sim/snow.js): one mesh over its cells, each vertex on
 * the surface the snow lies on and raised by the snow's depth there (read from a float
 * texture the simulation's field is copied into a few times a second). Where it is thin it
 * thins out to patches; packed snow (where feet, wheels and tracks came down: sim/groundMarks.js stampMark; where a dragon lay) is greyer
 * and smoother than fresh powder, and lies lower. Its normals come from the neighbouring
 * cells, so trails and the melted ring round a fire are seen by their light and shade.
 * Cells over a wall's edge are not joined (no curtains of snow down a wall).
 *
 * The surface it lies on is the one drawn (PLAN3 DK): the world's surface (render/worldSurface.js)
 * is drawn from above into a height map now and then (its bed: SnowRenderer.drawBed), and each
 * vertex stands on it, eased back to the snow's own bed (the simulation's,
 * on the ground's ramps) where the two are more than three voxels apart. The drawn ground is smoothed
 * and relaxed off the voxels (on a slope ~0.7 m over the ramps), coarser far off:
 * on a hill's top the snow stood a metre over it, a white table with its edge in the air, and far
 * off the coarse ground rose through it in squares. The look: a ripple of the wind in it and its
 * grain (in the normal, fading with distance), glints of its crystals catching the sun (each a facet
 * of its own, seen from one place and not the next), the light through it on its shaded side.
 *
 * Up close and far (FEAT-362, AAA-16: render/snowLook.js, src/files/rules/snow.json): the tier's close layer
 * (setTier: grain, ripples, sastrugi, lumps and hollows, glints; fading from its near to its far m to a calm
 * macro variation), the sky's light on it blue, its direct light eased under a high sun, wet where it melts,
 * grey by traffic and roads, berms at prints' and ruts' edges (a second texture, uSnow2: wet, dirt, berm, the
 * edge's depth); its own edge where its cover ends (the mesh half a cell on, the edge where the depth crosses
 * 0) and the joins over higher steps of the ground in a second group, cut where steeper than it lies.
 */
const VERT_HEAD = /* glsl */ `
uniform sampler2D uSnow;
uniform sampler2D uSnow2; // wet, dirt, berm (m), the edge's depth (m): render/snowLook.js cellExtras
uniform sampler2D uBed;
uniform float uCell;
uniform vec4 uBedK; // 1 / its width, 1 / its depth (m), on (0/1), how far (m) the drawn bed may be from the snow's own
attribute vec2 aCell;
varying float vDepth;
varying float vRho;
varying float vWet;
varying float vDirt;
varying vec3 vSnowPos;
float bedAt(ivec2 c, float base) {
  if (uBedK.z < 0.5) return base;
  vec2 p = (vec2(c) + 0.5) * uCell;
  float r = texture2D(uBed, vec2(p.x * uBedK.x, 1.0 - p.y * uBedK.y)).r;
  // (off the snow's own bed by more than uBedK.w: eased back to it, no spike or cliff where it goes)
  float o = r - 1000.0 - base;
  return r > 1.0 ? base + o * (1.0 - smoothstep(0.6 * uBedK.w, uBedK.w, abs(o))) : base;
}
float snowTop(ivec2 c) {
  vec4 s = texelFetch(uSnow, c, 0);
  return bedAt(c, s.b) + s.r + texelFetch(uSnow2, c, 0).b;
}
`;
const VERT_BEGIN = /* glsl */ `
vec4 snowS = texelFetch(uSnow, ivec2(aCell), 0);
vec4 snowX = texelFetch(uSnow2, ivec2(aCell), 0);
vec3 transformed = vec3(position.x, bedAt(ivec2(aCell), snowS.b) + snowS.r + snowX.b, position.z);
vDepth = snowS.r + snowX.a;
vRho = snowS.g;
vWet = snowX.r;
vDirt = snowX.g;
vSnowPos = transformed;
`;
const RE_DIR = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';

/** How far (m) the snow's mesh reaches out over the land round the box (the seam at its edge covered). */
export const SNOW_LIP = 0.3;
/** The ground the snow lies on that is the land itself (sim/snow.js SNOW_GROUND without the trees' wood and leaves): joined over its steps. */
export const SNOW_LAND = new Set([...SNOW_GROUND].filter((m) => !['pine', 'oak', 'willow', 'bark', 'twigs', 'leaves', 'needles'].includes(m)));

/**
 * The snow lying, for what else draws snow on itself (render/trees.js: the crowns and the boughs over
 * snowy ground): the field's texture (r: depth m, g: density, b: its bed) and uSnowMapK (1 / the
 * cell's size (m), on 0/1).
 */
export const SNOW_MAP = { uSnowMap: { value: null }, uSnowMapK: { value: new THREE.Vector2(5, 0) } };

/** The layer the world's surface is also drawn on, for the snow's bed (SnowRenderer.drawBed). */
export const SNOW_BED_LAYER = 7;

/**
 * The snow's material (FEAT-362): its shader the lying snow's (the field's textures in U), its tier's close layer a
 * define (SNOW_DETAIL), steep: the second group's (the joins over higher steps, cut where steeper than snow lies).
 * Its program's key: snow-v4, the detail level, steep.
 */
function snowMaterial(U, steep, detail) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75, metalness: 0 });
  // (on the drawn ground where it is thin: in front of it)
  m.polygonOffset = true;
  m.polygonOffsetFactor = -1;
  m.polygonOffsetUnits = -2;
  m.defines = { SNOW_DETAIL: detail };
  if (steep) m.defines.SNOW_STEEP = 1;
  patchShader(m, 'snow:115', (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_HEAD)
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
        {
          ivec2 c0 = ivec2(aCell);
          ivec2 sz0 = textureSize(uSnow, 0);
          float m0 = snowTop(c0);
          float l0 = snowTop(ivec2(max(c0.x - 1, 0), c0.y));
          float r0 = snowTop(ivec2(min(c0.x + 1, sz0.x - 1), c0.y));
          float d0 = snowTop(ivec2(c0.x, max(c0.y - 1, 0)));
          float u0 = snowTop(ivec2(c0.x, min(c0.y + 1, sz0.y - 1)));
          if (abs(l0 - m0) > uCell * 3.0) l0 = m0;
          if (abs(r0 - m0) > uCell * 3.0) r0 = m0;
          if (abs(d0 - m0) > uCell * 3.0) d0 = m0;
          if (abs(u0 - m0) > uCell * 3.0) u0 = m0;
          objectNormal = normalize(vec3(l0 - r0, 2.0 * uCell, d0 - u0));
        }`,
      )
      .replace('#include <begin_vertex>', VERT_BEGIN);
    // (the lights' chunk spelt out here, as three has it now (render/shadowCascades.js, lightLoops.js, probeGI.js patch it):
    // its sun's loop was looked for in the unexpanded #include, never found, and the glints and the glow through it were
    // never drawn, FEAT-362)
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin);
    // (after each directional light's and sun light's own light: three r187's sun lights have a loop of their own)
    for (const info of ['getSunLightInfo( sunLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight );']) {
      const d = sh.fragmentShader.indexOf(info);
      const r = d < 0 ? -1 : sh.fragmentShader.indexOf(RE_DIR, d);
      if (r >= 0) sh.fragmentShader = sh.fragmentShader.slice(0, r + RE_DIR.length) + snowSunGlsl() + sh.fragmentShader.slice(r + RE_DIR.length);
    }
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + snowFragHead())
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + snowColorGlsl())
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + SNOW_ROUGH_GLSL)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + snowNormalGlsl())
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + SNOW_SKY_GLSL);
  });
  m.customProgramCacheKey = () => `snow-v4|d${m.defines.SNOW_DETAIL}${steep ? '|steep' : ''}`;
  return m;
}

export class SnowRenderer {
  constructor(root) {
    this.root = root;
    this.mesh = null;
    this.uniforms = { uSnow: { value: null }, uSnow2: { value: null }, uCell: { value: 0.2 }, uBed: { value: null }, uBedK: { value: new THREE.Vector4(0, 0, 0, 1.5) }, uSnowFade: { value: new THREE.Vector2(30, 180) } };
    const U = this.uniforms;
    this.tier = snowTier('high');
    this.material = snowMaterial(U, false, this.tier.detail);
    this.steepMaterial = snowMaterial(U, true, this.tier.detail);
    U.uSnowFade.value.set(this.tier.near, this.tier.far);
    this.version = -1;
    this.geomVersion = -1;
    this.lastUpload = -1;
  }

  /**
   * The tier's close layer (render/quality.js TIER_SECTIONS.snowLook, src/files/rules/snow.json tiers): its detail
   * level (a define: the two snow programs again when it changes, nothing else's) and its near and far (m).
   */
  setTier(t) {
    const T = typeof t === 'string' ? snowTier(t) : t ?? snowTier('high');
    this.tier = T;
    this.uniforms.uSnowFade.value.set(T.near, T.far);
    for (const m of [this.material, this.steepMaterial])
      if (m.defines.SNOW_DETAIL !== T.detail) {
        m.defines.SNOW_DETAIL = T.detail;
        m.needsUpdate = true;
      }
  }

  setWorld(world) {
    this.world = world;
    this.drop();
  }

  drop() {
    if (this.mesh) {
      this.root.remove(this.mesh);
      this.mesh.geometry.dispose();
      this.mesh = null;
    }
    this.tex?.dispose();
    this.tex = null;
    this.tex2?.dispose();
    this.tex2 = null;
    this.uniforms.uSnow2.value = null;
    this.look = null;
    this.field = null;
    this.version = this.geomVersion = -1;
    SNOW_MAP.uSnowMap.value = null;
    SNOW_MAP.uSnowMapK.value.y = 0;
    this.uniforms.uBedK.value.z = 0;
    this.bedKey = null;
  }

  /** Share of the ground covered (0..1), for the land beyond the scene (render/archipelago.js). */
  cover() {
    return this.coverShare ?? 0;
  }

  /** Mean depth (m) of the snow where it can lie, for what is drawn round the scene (render/hull.js). */
  meanDepth() {
    return this.depthMean ?? 0;
  }

  update(time) {
    const w = this.world;
    const S = w?.snow;
    if (!S) {
      if (this.mesh) this.drop();
      this.coverShare = 0;
      this.depthMean = 0;
      return;
    }
    if (S !== this.field) {
      this.drop();
      this.field = S;
      this.data = new Float32Array(S.sx * S.sz * 4);
      this.tex = new THREE.DataTexture(this.data, S.sx, S.sz, THREE.RGBAFormat, THREE.FloatType);
      this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter;
      this.uniforms.uSnow.value = this.tex;
      // (wet, dirt, berm, the edge's depth: render/snowLook.js cellExtras)
      this.data2 = new Float32Array(S.sx * S.sz * 4);
      this.tex2 = new THREE.DataTexture(this.data2, S.sx, S.sz, THREE.RGBAFormat, THREE.FloatType);
      this.tex2.minFilter = this.tex2.magFilter = THREE.NearestFilter;
      this.uniforms.uSnow2.value = this.tex2;
      this.uniforms.uCell.value = S.sh;
      SNOW_MAP.uSnowMap.value = this.tex;
      SNOW_MAP.uSnowMapK.value.set(1 / S.sh, 1);
      // (the drawn bed within three voxels of the snow's own)
      this.uniforms.uBedK.value.w = Math.max(0.5, 3 * w.h);
    }
    if (S.geomVersion !== this.geomVersion) this.build(S, w);
    // copy the field over a few times a second at most (and when footprints are made)
    const now = performance.now();
    if (S.version !== this.version && now - this.lastUpload > 200) {
      const d = this.data;
      let covered = 0;
      let cells = 0;
      let sum = 0;
      for (let j = 0; j < S.depth.length; j++) {
        d[j * 4] = S.depth[j];
        d[j * 4 + 1] = S.rho[j];
        d[j * 4 + 2] = S.base[j];
        if (S.cover[j]) {
          cells++;
          if (S.depth[j] > 0.01) covered++;
          sum += S.depth[j];
        }
      }
      this.coverShare = cells ? covered / cells : 0;
      this.depthMean = cells ? sum / cells : 0;
      // (what else it shows: wet, grey by traffic and roads, berms, its edge; the edge cells' bed where they stand)
      const L = this.look;
      cellExtras(S, L, this.data2, L?.bed);
      if (L) for (const j of L.edges.cells) d[j * 4 + 2] = L.bed[j];
      this.tex.needsUpdate = true;
      this.tex2.needsUpdate = true;
      this.version = S.version;
      this.lastUpload = now;
    }
    void time;
  }

  /**
   * The snow's bed: the world's surface (render/worldSurface.js, its meshes also on SNOW_BED_LAYER)
   * drawn from straight above into a height map (r: its height + 1000 m; 0 where nothing is drawn),
   * again when it was meshed again (surface.batchVersion: a chunk changed, or its detail with the
   * camera's distance), at most twice a second. One draw of the surface with a plain shader, no
   * shadows, at the snow's cells (at most 2048 a side). Without float targets (WebGL1, no
   * EXT_color_buffer_float) the snow lies on its own bed as before.
   */
  drawBed(renderer, scene, surface) {
    const S = this.field;
    const U = this.uniforms.uBedK.value;
    if (!S || !this.mesh || !surface?.visible || !surface.ready || !renderer?.capabilities?.isWebGL2 || !renderer.extensions.has('EXT_color_buffer_float')) {
      U.z = 0;
      return;
    }
    const key = `${surface.batchVersion}|${S.geomVersion}`;
    const now = performance.now();
    if (key === this.bedKey || now - (this.bedT ?? -1e9) < 500) return;
    this.bedKey = key;
    this.bedT = now;
    const W = S.sx * S.sh, D = S.sz * S.sh;
    const tw = Math.min(2048, S.sx), th = Math.min(2048, S.sz);
    if (!this.bedRT || this.bedRT.width !== tw || this.bedRT.height !== th) {
      this.bedRT?.dispose();
      this.bedRT = new THREE.WebGLRenderTarget(tw, th, { type: THREE.FloatType, format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true, generateMipmaps: false });
    }
    const Y = (this.world?.size?.[1] ?? 100) + 20;
    const cam = (this.bedCam ??= new THREE.OrthographicCamera());
    // (looking straight down, its up −z: x across the map, z down it)
    cam.left = -W / 2;
    cam.right = W / 2;
    cam.top = D / 2;
    cam.bottom = -D / 2;
    cam.near = 0.1;
    cam.far = Y + 200;
    cam.position.set(W / 2, Y, D / 2);
    cam.rotation.set(-Math.PI / 2, 0, 0);
    cam.layers.set(SNOW_BED_LAYER);
    if (cam.parent !== this.root) this.root.add(cam);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
    const mat = (this.bedMat ??= new THREE.ShaderMaterial({
      uniforms: { uTop: { value: 0 } },
      vertexShader: 'varying float vZ;\nvoid main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vZ = mv.z; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform float uTop;\nvarying float vZ;\nvoid main() { gl_FragColor = vec4(uTop + vZ + 1000.0, 0.0, 0.0, 1.0); }',
      side: THREE.DoubleSide,
      toneMapped: false,
    }));
    mat.uniforms.uTop.value = Y;
    const was = { rt: renderer.getRenderTarget(), ov: scene.overrideMaterial, bg: scene.background, fog: scene.fog, sh: renderer.shadowMap.autoUpdate, a: renderer.getClearAlpha(), c: renderer.getClearColor(new THREE.Color()) };
    scene.overrideMaterial = mat;
    scene.background = null;
    scene.fog = null;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.bedRT);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, true, false);
    renderer.render(scene, cam);
    renderer.setRenderTarget(was.rt);
    renderer.setClearColor(was.c, was.a);
    renderer.shadowMap.autoUpdate = was.sh;
    scene.overrideMaterial = was.ov;
    scene.background = was.bg;
    scene.fog = was.fog;
    this.uniforms.uBed.value = this.bedRT.texture;
    U.set(1 / W, 1 / D, 1, Math.max(0.5, 3 * (this.world?.h ?? 0.2)));
  }

  build(S, w) {
    if (this.mesh) {
      this.root.remove(this.mesh);
      this.mesh.geometry.dispose();
      this.mesh = null;
    }
    this.geomVersion = S.geomVersion;
    const { sx, sz, sh, base, cover } = S;
    const n = sx * sz;
    const pos = new Float32Array(n * 3);
    const cell = new Float32Array(n * 2);
    for (let z = 0; z < sz; z++)
      for (let x = 0; x < sx; x++) {
        const j = x + sx * z;
        // (the outer cells' vertices out past the box's edge by SNOW_LIP: at their middles a strip of
        // half a cell of bare ground was left round the scene, a dark border against the snowy land
        // round it; at the edge itself the ground's side under the snow's few centimetres still
        // showed as a thin dark dotted line)
        pos[j * 3] = x === 0 ? -SNOW_LIP : x === sx - 1 ? sx * sh + SNOW_LIP : (x + 0.5) * sh;
        pos[j * 3 + 1] = base[j];
        pos[j * 3 + 2] = z === 0 ? -SNOW_LIP : z === sz - 1 ? sz * sh + SNOW_LIP : (z + 0.5) * sh;
        cell[j * 2] = x;
        cell[j * 2 + 1] = z;
      }
    // quads between four cells that can all hold snow, not over a wall's edge
    const step = w.h * 0.8;
    // (over the ground a step of a voxel or two is joined: the snow there stands on the drawn ground, its
    // slope, drawBed; where a terrace's ramps cross, the step was left in the snow's own bed and the
    // snow had holes along it in crosses)
    const ground = (j) => S.top[j] >= 0 && SNOW_GROUND.has(MATERIALS[w.mat[S.top[j]]].name);
    // (and on the land itself, rock, earth, sand or ice, not a tree's wood, a step of up to four voxels: the snow
    // stands on the drawn slope there too (drawBed; eased back to its own bed past uBedK.w, a slope still). On a steep peak the voxels step three or four at a time, and
    // the Terrain CW showcase's snow peak had rows of holes along its terraces, the rock showing through in
    // diamonds, the "dotted band" of round 5: PLAN3 FO)
    const land = (j) => S.top[j] >= 0 && SNOW_LAND.has(MATERIALS[w.mat[S.top[j]]].name);
    const landStep = Math.max(0.5, w.h * 4.2);
    // (FEAT-362, AAA-16 (2): the snow's own edge. Where its cover ends the quads run on over the cells next to it
    // (edgeCells: their vertices on their neighbours' bed, their depth below 0), the edge where the depth crosses 0:
    // smooth across the cells, not their squares. Steps of the ground over the joins above, up to edge.joinVoxels,
    // joined in a second group cut where it is steeper than snow lies (the slits along them closed where the drawn
    // ground is a slope; a smooth edge where it is a cliff))
    const edges = edgeCells(S, w);
    const edgeAt = new Uint8Array(n);
    for (const j of edges.cells) edgeAt[j] = 1;
    this.look = { edges, road: roadNear(S, pavedMask(S, w)), bed: new Float32Array(n) };
    edges.cells.forEach((j, k) => (pos[j * 3 + 1] = edges.base[k]));
    const steepStep = w.h * SNOW_LOOK.edge.joinVoxels;
    const joined = (q, lim) => {
      let lo = Infinity, hi = -Infinity;
      for (const j of q) (lo = Math.min(lo, base[j])), (hi = Math.max(hi, base[j]));
      const dh = hi - lo;
      if (dh <= step) return 1;
      if (dh <= w.h * 2.6 && q.every(ground)) return 1;
      if (dh <= landStep && q.every(land)) return 1;
      return lim && dh <= steepStep && q.every(ground) ? 2 : 0;
    };
    const idx = [], steep = [];
    for (let z = 0; z + 1 < sz; z++)
      for (let x = 0; x + 1 < sx; x++) {
        const a = x + sx * z;
        const b = a + 1;
        const c = a + sx;
        const d = c + 1;
        const q = [a, b, c, d];
        const cov = q.filter((j) => cover[j]);
        if (cov.length === 4) {
          const k = joined(q, true);
          if (k === 1) idx.push(a, c, b, b, c, d);
          else if (k === 2) steep.push(a, c, b, b, c, d);
          continue;
        }
        // (at the cover's edge: the rest edge cells, the covered ones joined among themselves)
        if (!cov.length || !q.every((j) => cover[j] || edgeAt[j]) || joined(cov, false) !== 1) continue;
        idx.push(a, c, b, b, c, d);
      }
    if (!idx.length && !steep.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aCell', new THREE.BufferAttribute(cell, 2));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const all = idx.concat(steep);
    geo.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(all, 1) : new THREE.Uint16BufferAttribute(all, 1));
    geo.addGroup(0, idx.length, 0);
    if (steep.length) geo.addGroup(idx.length, steep.length, 1);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(...w.size.map((v) => v / 2)), Math.hypot(...w.size));
    this.mesh = new THREE.Mesh(geo, [this.material, this.steepMaterial]);
    this.mesh.receiveShadow = true;
    this.mesh.castShadow = false;
    cullStatic(this.mesh); // (its geometry's sphere is the world's: the shader lifts it by the snow's depth)
    this.root.add(this.mesh);
    this.version = -1; // fill the texture
    this.lastUpload = -1;
  }
}
