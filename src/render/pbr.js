import * as THREE from 'three';
import { MATERIALS } from '../sim/materials.js';
import { BAKE_VERT, BAKE_FRAG } from './pbrBake.js';

/**
 * The procedural PBR material library: textured, lit surfaces with no image files.
 *
 * API (for the voxel world's surface, render/worldSurface.js, and for meshes modelled by hand):
 *
 *   import { material, PBR_NAMES } from './render/pbr.js';
 *   const wall = material('brick');                          // a THREE.MeshStandardMaterial
 *   const door = material('timberPlanks', { color: '#7a4a2a', scale: 0.5, space: 'object' });
 *
 *   material(name, opts) -> THREE.MeshStandardMaterial (MeshStandardMaterial's own options still
 *   work on it afterwards: side, transparent, opacity, envMapIntensity, ...). opts:
 *     color      tint multiplied into the albedo (hex, CSS string, THREE.Color or [r, g, b] in sRGB);
 *                default white (the material's own colour)
 *     scale      size of the pattern: × the material's natural tile (PBR_LAYERS[k].tile metres);
 *                0.5 = bricks half the size. Default 1
 *     space      'world' (default: seamless across meshes, for what does not move) or 'object'
 *                (the pattern moves with the mesh: doors, carts, boats; the mesh must not be
 *                scaled unevenly)
 *     uv         true: use the mesh's own uv (× 1/tile per metre: uv in metres) instead of the
 *                triplanar projection; for planks that must run along a curved hull, say
 *     roughness  × the texture's roughness (default 1); metalness: overrides the texture's
 *     normalScale strength of the relief (default 1)
 *     dirt, moss weathering: dirt in the crevices and near the ground, moss on what faces up
 *                (× the material's own amounts, PBR_LAYERS; 0 = clean). Default 1
 *     groundY    world height of the ground under it (for the darkening near the ground);
 *                default: none
 *     transparent, opacity, side: passed on ('glass' is transparent at 0.3 by default)
 *   Materials made by material() share one shader program (only uniforms differ): any number of
 *   them costs no extra compiles. It works before the textures are baked (each shows its mean
 *   colour until then).
 *
 *   PBR_NAMES                 the names, in layer order
 *   PBR_LAYERS                per name: tile (m), base colour (sRGB), relief (m), weathering
 *                             (moss, dirt), sharp (does the voxel mesher keep its edges: 0..1),
 *                             tintWeight (how much a voxel's own colour shows through)
 *   PBR_OF_MAT                Uint8Array: the layer of every simulation material id (sim/materials.js)
 *   pbrOfMaterial(name)       the layer name of a simulation material
 *   bakePBR(renderer, size)   bake the textures (render/view.js does, once; again for another size):
 *                             a Promise; the programs compile in parallel and the page keeps
 *                             running meanwhile (until then every surface shows its mean colour)
 *   setPBRQuality({ hex, tri, macro })  hex tiling, full triplanar, the large-scale variation
 *   PBR_UNIFORMS              the shared uniforms (textures, per-layer tables, quality, moss amount)
 *   injectPBR(shader, mode)   the shader hooks (mode 'mesh' or 'voxel'); used by material() and
 *                             render/worldSurface.js
 *
 * The names: stoneAshlar stoneRubble brick plaster timberPlanks timberBeam bark soil grass sand
 * wetSand gravel cobbles moss thatch roofTiles shingles iron steel glass cloth rock concrete
 * waterEdge char ash.
 *
 * How it works. Each material is a GLSL function of a point on its tile (render/pbrBake.js),
 * baked on the GPU into two texture arrays, one layer each: albedo + height, normal + roughness +
 * metalness. In the shader every surface samples them triplanar (three projections blended by
 * the normal, the normal maps joined with the "whiteout" blend), each projection hex-tiled
 * (Mikkelsen 2022: the plane cut into hexagons, each taking the tile at a random offset, blended
 * by height at the seams, so no repeat shows), with a large-scale variation in brightness on top.
 * Ambient occlusion comes from the height (the joints, the pores) and, on the voxel surface, from
 * the mesh. Weathering: dirt in the crevices (the texture's hollows, the mesh's occlusion) and
 * near the ground, moss on upward faces (more in the hollows), by the material's susceptibility.
 */

const L = (name, tile, base, o = {}) => ({
  name,
  tile,
  base,
  relief: o.relief ?? 0.01,
  ao: o.ao ?? 0.7,
  moss: o.moss ?? 0,
  dirt: o.dirt ?? 0.4,
  sharp: o.sharp ?? 0,
  tintWeight: o.tw ?? 0.5,
  metal: o.metal ?? 0,
  // (hex tiling: for what has no courses to keep in line; bricks, blocks, tiles and boards repeat on their own lattice)
  hex: o.hex ?? 0,
});

/** The layers: name, metres per tile, mean albedo (sRGB), and how each behaves. */
export const PBR_LAYERS = [
  L('stoneAshlar', 2, [0.64, 0.6, 0.53], { relief: 0.025, moss: 0.8, dirt: 0.8, sharp: 1, tw: 0.35 }),
  L('stoneRubble', 2, [0.56, 0.53, 0.48], { relief: 0.05, moss: 1, dirt: 0.9, sharp: 0.7, tw: 0.35, hex: 1 }),
  L('brick', 2, [0.56, 0.3, 0.22], { relief: 0.014, moss: 0.6, dirt: 0.7, sharp: 1, tw: 0.4 }),
  L('plaster', 2, [0.84, 0.81, 0.74], { relief: 0.004, moss: 0.3, dirt: 0.8, sharp: 1, tw: 1, hex: 1 }),
  L('timberPlanks', 2, [0.5, 0.38, 0.26], { relief: 0.008, moss: 0.4, dirt: 0.6, sharp: 1, tw: 0.6 }),
  L('timberBeam', 2, [0.42, 0.31, 0.21], { relief: 0.01, moss: 0.3, dirt: 0.6, sharp: 1, tw: 0.6 }),
  L('bark', 1, [0.34, 0.28, 0.22], { relief: 0.035, moss: 0.8, dirt: 0.3, sharp: 0.3, tw: 0.4, hex: 1 }),
  L('soil', 2, [0.36, 0.27, 0.19], { relief: 0.025, dirt: 0.2, tw: 0.3, hex: 1 }),
  L('grass', 2, [0.36, 0.47, 0.18], { relief: 0.03, dirt: 0.1, tw: 0.35, hex: 1 }),
  L('sand', 2, [0.78, 0.7, 0.53], { relief: 0.008, dirt: 0.1, tw: 0.4, hex: 1 }),
  L('wetSand', 2, [0.52, 0.45, 0.34], { relief: 0.005, dirt: 0.1, tw: 0.4, hex: 1 }),
  L('gravel', 1, [0.5, 0.47, 0.42], { relief: 0.035, dirt: 0.3, tw: 0.3, hex: 1 }),
  L('cobbles', 2, [0.5, 0.48, 0.44], { relief: 0.045, moss: 0.5, dirt: 0.7, tw: 0.3, hex: 1 }),
  L('moss', 1, [0.25, 0.35, 0.12], { relief: 0.02, tw: 0.3, hex: 1 }),
  L('thatch', 1, [0.6, 0.5, 0.32], { relief: 0.05, moss: 0.6, dirt: 0.3, sharp: 0.3, tw: 0.5 }),
  L('roofTiles', 2, [0.6, 0.32, 0.21], { relief: 0.035, moss: 0.9, dirt: 0.6, sharp: 0.6, tw: 0.4 }),
  L('shingles', 2, [0.46, 0.39, 0.33], { relief: 0.025, moss: 0.9, dirt: 0.5, sharp: 0.6, tw: 0.45 }),
  L('iron', 1, [0.3, 0.3, 0.31], { relief: 0.003, dirt: 0.5, sharp: 1, tw: 0.6, metal: 1, hex: 1 }),
  L('steel', 1, [0.62, 0.63, 0.65], { relief: 0.001, dirt: 0.3, sharp: 1, tw: 1, metal: 1, hex: 1 }),
  L('glass', 1, [0.9, 0.92, 0.92], { relief: 0.0005, dirt: 0.3, sharp: 1, tw: 1, hex: 1 }),
  L('cloth', 0.25, [0.6, 0.55, 0.48], { relief: 0.002, dirt: 0.3, sharp: 0.5, tw: 1 }),
  L('rock', 4, [0.48, 0.46, 0.42], { relief: 0.15, moss: 0.6, dirt: 0.5, sharp: 0.2, tw: 0.35, hex: 1 }),
  L('concrete', 2, [0.6, 0.59, 0.56], { relief: 0.005, moss: 0.4, dirt: 0.7, sharp: 1, tw: 0.6, hex: 1 }),
  L('waterEdge', 2, [0.33, 0.28, 0.22], { relief: 0.025, tw: 0.3, hex: 1 }),
  L('char', 1, [0.07, 0.065, 0.06], { relief: 0.02, sharp: 0.5, tw: 0, hex: 1 }),
  L('ash', 1, [0.5, 0.49, 0.47], { relief: 0.006, tw: 0.5, hex: 1 }),
];
export const PBR_NAMES = PBR_LAYERS.map((l) => l.name);
export const PBR = Object.fromEntries(PBR_NAMES.map((n, k) => [n, k]));
const N = PBR_LAYERS.length;

/** The simulation's materials (sim/materials.js) drawn as which layer; anything not named: plaster. */
const OF_SIM = {
  soil: 'soil', wood: 'timberPlanks', bark: 'bark', oak: 'bark', willow: 'bark', pine: 'bark', deadWood: 'timberBeam', twigs: 'bark',
  leaves: 'moss', needles: 'moss', grass: 'grass', steel: 'steel', basalt: 'rock', aluminium: 'steel', copper: 'steel', glass: 'glass',
  ceramic: 'plaster', brick: 'brick', concrete: 'concrete', plaster: 'plaster', ceilingTile: 'plaster', steelProfile: 'steel', cable: 'iron',
  stone: 'stoneAshlar', deckSteel: 'steel', bedrock: 'rock', quarrySand: 'gravel', ossuary: 'stoneRubble', bone: 'plaster', tiles: 'roofTiles',
  shingles: 'shingles', rubber: 'concrete', plastic: 'plaster', foam: 'plaster', fabric: 'cloth', paper: 'plaster', pages: 'plaster', books: 'cloth',
  wax: 'plaster', beeswax: 'plaster', wick: 'cloth', gasoline: 'glass', propane: 'glass', water: 'glass', charcoal: 'char', ash: 'ash',
  ashlar: 'stoneAshlar', beachSand: 'sand', hillRock: 'rock', cotton: 'cloth', polyester: 'cloth', brass: 'steel', sandstone: 'stoneAshlar',
  pitch: 'char', mud: 'waterEdge', tephra: 'ash', liion: 'steel', butane: 'glass', forgeCoal: 'char',
};
/** The layer name of a simulation material (by its name). */
export const pbrOfMaterial = (name) => OF_SIM[name] ?? 'plaster';
/** The layer of every simulation material id. */
export const PBR_OF_MAT = Uint8Array.from(MATERIALS, (m) => PBR[pbrOfMaterial(m.name)]);

const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
/** Mean albedo of each layer, linear (what a voxel's own colour is compared with). */
export const PBR_BASE_LINEAR = PBR_LAYERS.map((l) => l.base.map(srgbToLinear));

export const PBR_UNIFORMS = {
  uPbrA: { value: null },
  uPbrB: { value: null },
  uPbrReady: { value: 0 },
  uPbrTile: { value: PBR_LAYERS.map((l) => l.tile) },
  // x: ambient occlusion from the height, y: moss, z: dirt, w: metalness of its metal parts
  uPbrInfo: { value: PBR_LAYERS.map((l) => new THREE.Vector4(l.ao, l.moss, l.dirt, l.metal)) },
  uPbrBase: { value: PBR_BASE_LINEAR.map((c) => new THREE.Vector3(...c)) },
  uPbrHex: { value: 1 },
  uPbrHexL: { value: PBR_LAYERS.map((l) => l.hex) },
  uPbrTri: { value: 1 },
  uPbrMacro: { value: 1 },
  uPbrMoss: { value: 1 }, // the world's moss (less in a dry place)
};

/** Quality: hex tiling (3 taps a projection), full triplanar (else the dominant axis), the large-scale variation. */
export function setPBRQuality({ hex = true, tri = true, macro = true } = {}) {
  PBR_UNIFORMS.uPbrHex.value = hex ? 1 : 0;
  PBR_UNIFORMS.uPbrTri.value = tri ? 1 : 0;
  PBR_UNIFORMS.uPbrMacro.value = macro ? 1 : 0;
}

let baked = null;
let baking = null;
/**
 * Bake every layer (once; again only for another size): two array render targets, two small
 * programs per layer (albedo + height; then roughness, metalness and the normal from that
 * height), compiled in parallel first. size: texels per tile. Resolves to the time it took (ms).
 */
export function bakePBR(renderer, size = 512) {
  if (baked?.size === size) return Promise.resolve(0);
  if (baking?.size === size) return baking.promise;
  const job = { size };
  job.promise = bakeNow(renderer, size, job);
  baking = job;
  return job.promise;
}

async function bakeNow(renderer, size, job) {
  const t0 = performance.now();
  const opts = { depthBuffer: false, type: THREE.UnsignedByteType, format: THREE.RGBAFormat };
  const mk = () => {
    const rt = new THREE.WebGLArrayRenderTarget(size, size, N, opts);
    const t = rt.texture;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    // (mipmapped from the start: storage allocated without levels cannot take them later)
    t.generateMipmaps = true;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return rt;
  };
  const A = mk();
  const B = mk();
  // (allocated with their mip levels, then the levels made once at the end, not after every layer)
  renderer.initRenderTarget(A);
  renderer.initRenderTarget(B);
  A.texture.generateMipmaps = B.texture.generateMipmaps = false;
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(quad);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const mats = [];
  for (let k = 0; k < N; k++) {
    const l = PBR_LAYERS[k];
    for (const pass of [0, 1])
      mats.push(
        new THREE.ShaderMaterial({
          vertexShader: BAKE_VERT,
          fragmentShader: BAKE_FRAG,
          defines: { LAYER: k, PASS: pass },
          uniforms: {
            uBase: { value: new THREE.Vector3(...PBR_BASE_LINEAR[k]) },
            uTile: { value: l.tile },
            uRelief: { value: l.relief },
            uTexel: { value: 1 / size },
            uSeed: { value: 0.37 + k * 1.618 },
            uOne: { value: 1 },
            uOct: { value: 7 },
            uA: { value: A.texture },
            uLayer: { value: k },
          },
          depthTest: false,
          depthWrite: false,
          toneMapped: false,
        }),
      );
  }
  // every program compiled first, in parallel (KHR_parallel_shader_compile), for a render target
  // (their output as it will be: linear, no tone mapping)
  const comp = new THREE.Scene();
  for (const m of mats) {
    const q = new THREE.Mesh(quad.geometry, m);
    q.frustumCulled = false;
    comp.add(q);
  }
  const was0 = renderer.getRenderTarget();
  renderer.setRenderTarget(A, 0);
  const pending = renderer.compileAsync(comp, cam);
  renderer.setRenderTarget(was0);
  await pending;
  if (baking !== job) {
    // (another size asked for meanwhile)
    for (const m of mats) m.dispose();
    A.dispose();
    B.dispose();
    return 0;
  }
  const was = renderer.getRenderTarget();
  const auto = renderer.autoClear;
  renderer.autoClear = false;
  for (const [pass, rt] of [[0, A], [1, B]])
    for (let k = 0; k < N; k++) {
      quad.material = mats[k * 2 + pass];
      renderer.setRenderTarget(rt, k);
      renderer.render(scene, cam);
    }
  renderer.setRenderTarget(was);
  renderer.autoClear = auto;
  // the mip levels, once (three r169 binds an array target as TEXTURE_2D for this: it never makes them)
  const gl = renderer.getContext();
  for (const rt of [A, B]) {
    renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, renderer.properties.get(rt.texture).__webglTexture);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    renderer.state.unbindTexture();
  }
  for (const m of mats) m.dispose();
  quad.geometry.dispose();
  if (baked) {
    baked.A.dispose();
    baked.B.dispose();
  }
  baked = { size, A, B };
  baking = null;
  PBR_UNIFORMS.uPbrA.value = A.texture;
  PBR_UNIFORMS.uPbrB.value = B.texture;
  PBR_UNIFORMS.uPbrReady.value = 1;
  PBR_UNIFORMS.bakeMs = performance.now() - t0;
  return PBR_UNIFORMS.bakeMs;
}

/** The runtime sampling: triplanar, hex-tiled, from the baked arrays. */
export const PBR_GLSL = /* glsl */ `
#define PBR_N ${N}
#define PBR_CHAR ${PBR.char}.0
uniform highp sampler2DArray uPbrA;
uniform highp sampler2DArray uPbrB;
uniform float uPbrReady, uPbrHex, uPbrTri, uPbrMacro, uPbrMoss;
uniform float uPbrTile[PBR_N];
uniform vec4 uPbrInfo[PBR_N];
uniform vec3 uPbrBase[PBR_N];
uniform float uPbrHexL[PBR_N];
struct PbrS { vec3 a; float h; vec3 n; float r; float m; };

vec2 pbrH22(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
float pbrVN(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = pbrH22(i).x, b = pbrH22(i + vec2(1.0, 0.0)).x, c = pbrH22(i + vec2(0.0, 1.0)).x, d = pbrH22(i + 1.0).x;
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

// one projection's lookup: hex-tiled (three taps at random offsets, blended by height) or plain
void pbrTap(vec2 uv, vec2 dx, vec2 dy, float L, out vec4 A, out vec4 B) {
  if (uPbrHex < 0.5 || uPbrHexL[int(L + 0.5)] < 0.5) {
    A = textureGrad(uPbrA, vec3(uv, L), dx, dy);
    B = textureGrad(uPbrB, vec3(uv, L), dx, dy);
    return;
  }
  vec2 s = uv * 2.0;
  vec2 sk = vec2(s.x, -0.57735027 * s.x + 1.15470054 * s.y) * 1.7320508;
  vec2 bs = floor(sk);
  vec3 t = vec3(fract(sk), 0.0);
  t.z = 1.0 - t.x - t.y;
  float sg = step(0.0, -t.z), s2 = 2.0 * sg - 1.0;
  vec3 w = vec3(-t.z * s2, sg - t.y * s2, sg - t.x * s2);
  vec2 o1 = pbrH22(bs + vec2(sg)), o2 = pbrH22(bs + vec2(sg, 1.0 - sg)), o3 = pbrH22(bs + vec2(1.0 - sg, sg));
  vec4 a1 = textureGrad(uPbrA, vec3(uv + o1, L), dx, dy);
  vec4 a2 = textureGrad(uPbrA, vec3(uv + o2, L), dx, dy);
  vec4 a3 = textureGrad(uPbrA, vec3(uv + o3, L), dx, dy);
  vec3 k = w * vec3(a1.a, a2.a, a3.a) + w * 0.2;
  k = k * k; k = k * k;
  k /= (k.x + k.y + k.z);
  A = a1 * k.x + a2 * k.y + a3 * k.z;
  B = textureGrad(uPbrB, vec3(uv + o1, L), dx, dy) * k.x + textureGrad(uPbrB, vec3(uv + o2, L), dx, dy) * k.y + textureGrad(uPbrB, vec3(uv + o3, L), dx, dy) * k.z;
}

// triplanar: p the position and n the normal (unit) in the same space, scale × the tile
PbrS pbrSample(float L, vec3 p, vec3 n, float scale) {
  PbrS s;
  int li = int(L + 0.5);
  if (uPbrReady < 0.5) {
    s.a = uPbrBase[li]; s.h = 0.5; s.n = n; s.r = 0.85; s.m = 0.0;
    return s;
  }
  vec3 q = p / (uPbrTile[li] * scale);
  vec3 dqx = dFdx(q), dqy = dFdy(q);
  vec3 w = abs(n); w = w * w; w = w * w;
  if (uPbrTri < 0.5) w = step(max(w.yzx, w.zxy), w);
  w /= (w.x + w.y + w.z);
  vec3 sgn = vec3(n.x < 0.0 ? -1.0 : 1.0, n.y < 0.0 ? -1.0 : 1.0, n.z < 0.0 ? -1.0 : 1.0);
  vec4 A = vec4(0.0), B = vec4(0.0);
  vec3 nn = vec3(0.0);
  vec4 a, b;
  if (w.x > 0.03) {
    vec2 f = vec2(sgn.x, 1.0);
    pbrTap(q.zy * f, dqx.zy * f, dqy.zy * f, L, a, b);
    vec3 tn = vec3(b.xy * 2.0 - 1.0, 0.0); tn.x *= sgn.x; tn.z = sqrt(max(0.0, 1.0 - dot(tn.xy, tn.xy)));
    tn = vec3(tn.xy + n.zy, abs(tn.z) * n.x);
    nn += tn.zyx * w.x; A += a * w.x; B += b * w.x;
  }
  if (w.y > 0.03) {
    vec2 f = vec2(sgn.y, 1.0);
    pbrTap(q.xz * f, dqx.xz * f, dqy.xz * f, L, a, b);
    vec3 tn = vec3(b.xy * 2.0 - 1.0, 0.0); tn.x *= sgn.y; tn.z = sqrt(max(0.0, 1.0 - dot(tn.xy, tn.xy)));
    tn = vec3(tn.xy + n.xz, abs(tn.z) * n.y);
    nn += tn.xzy * w.y; A += a * w.y; B += b * w.y;
  }
  if (w.z > 0.03) {
    vec2 f = vec2(-sgn.z, 1.0);
    pbrTap(q.xy * f, dqx.xy * f, dqy.xy * f, L, a, b);
    vec3 tn = vec3(b.xy * 2.0 - 1.0, 0.0); tn.x *= -sgn.z; tn.z = sqrt(max(0.0, 1.0 - dot(tn.xy, tn.xy)));
    tn = vec3(tn.xy + n.xy, abs(tn.z) * n.z);
    nn += tn.xyz * w.z; A += a * w.z; B += b * w.z;
  }
  float tw = max(1e-4, (w.x > 0.03 ? w.x : 0.0) + (w.y > 0.03 ? w.y : 0.0) + (w.z > 0.03 ? w.z : 0.0));
  A /= tw; B /= tw;
  s.a = A.rgb; s.h = A.a; s.r = B.z; s.m = B.w;
  s.n = normalize(nn + n * 1e-4);
  if (uPbrMacro > 0.5) {
    // the large scale: brightness wandering over metres (no tile repeats at a distance)
    vec2 mp = (abs(n.y) > 0.7 ? p.xz : abs(n.x) > abs(n.z) ? p.zy : p.xy) / (uPbrTile[li] * scale);
    float v = pbrVN(mp * 0.23) * 0.6 + pbrVN(mp * 0.71 + 3.1) * 0.4;
    s.a *= 0.8 + 0.4 * v;
  }
  return s;
}

// weathering: dirt in the crevices (ao: the mesh's occlusion, 1 open) and near the ground, moss on what faces up
void pbrWeather(inout PbrS s, float L, vec3 pw, vec3 nw, float ao, float above, float dirtK, float mossK) {
  vec4 info = uPbrInfo[int(L + 0.5)];
  float cav = 1.0 - s.h;
  float dirt = info.z * dirtK * clamp(cav * 0.7 + (1.0 - ao) * 1.1 - 0.25, 0.0, 1.0);
  s.a = mix(s.a, s.a * vec3(0.5, 0.45, 0.38), dirt);
  s.r = mix(s.r, 1.0, dirt * 0.4);
  float gnd = info.z * dirtK * (1.0 - smoothstep(0.0, 0.8, above));
  s.a *= 1.0 - 0.45 * gnd;
  float up = smoothstep(0.3, 0.85, nw.y);
  float moss = 0.8 * info.y * mossK * uPbrMoss * up;
  if (moss > 0.01) {
    float mn = pbrVN(pw.xz * 1.3) * 0.65 + pbrVN(pw.xz * 5.1 + 7.0) * 0.35;
    moss *= smoothstep(0.62, 0.92, mn + cav * 0.4 + (1.0 - ao) * 0.4);
    float fine = pbrVN(pw.xz * 61.0 + pw.y * 13.0);
    vec3 mc = mix(vec3(0.05, 0.075, 0.018), vec3(0.11, 0.14, 0.035), fine);
    s.a = mix(s.a, mc, moss);
    s.r = mix(s.r, 0.95, moss);
    s.m *= 1.0 - moss;
    s.n = normalize(mix(s.n, nw, moss * 0.6));
  }
}
`;

/**
 * The shader hooks of a MeshStandardMaterial: mode 'mesh' (one layer, uniforms of material())
 * or 'voxel' (render/worldSurface.js: per triangle up to three layers with their weights, the
 * simulation's colour, glow, wetness and char per vertex).
 */
export function injectPBR(shader, mode, space = 'world', useUv = false) {
  Object.assign(shader.uniforms, PBR_UNIFORMS);
  const voxel = mode === 'voxel';
  const objSpace = space === 'object';
  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      `#include <common>
varying vec3 vPbrP;
varying vec3 vPbrN;
${useUv ? 'varying vec2 vPbrUv;' : ''}
${voxel ? 'attribute vec3 aPbrIds;\nattribute float aPbrCorner;\nattribute vec4 aPbrMisc;\nflat varying vec3 vPbrIds;\nvarying vec3 vPbrBary;\nvarying vec4 vPbrMisc;' : ''}`,
    )
    .replace(
      '#include <project_vertex>',
      `#include <project_vertex>
{
  vec4 pp = vec4(transformed, 1.0);
  vec3 pn = objectNormal;
  #ifdef USE_INSTANCING
  pp = instanceMatrix * pp;
  pn = mat3(instanceMatrix) * pn;
  #endif
  ${objSpace ? 'vPbrP = pp.xyz; vPbrN = pn;' : 'vPbrP = (modelMatrix * pp).xyz; vPbrN = mat3(modelMatrix) * pn;'}
  ${useUv ? 'vPbrUv = uv;' : ''}
  ${voxel ? 'vPbrIds = aPbrIds; vPbrBary = vec3(aPbrCorner < 0.5 ? 1.0 : 0.0, aPbrCorner > 0.5 && aPbrCorner < 1.5 ? 1.0 : 0.0, aPbrCorner > 1.5 ? 1.0 : 0.0); vPbrMisc = aPbrMisc;' : ''}
}`,
    );
  const uniformsMesh = voxel
    ? 'uniform float uPbrOn;'
    : 'uniform float uPbrLayer, uPbrScale, uPbrRough, uPbrMetal, uPbrNrm, uPbrGroundY;\nuniform vec3 uPbrTint;\nuniform vec2 uPbrWeather;\nuniform mat4 modelMatrix;';
  // the sampled surface: for the voxels the triangle's layers blended (by the corners' weights
  // and the heights), char over it; for a mesh its one layer, tinted
  const main = voxel
    ? `
PbrS pbrMain(vec3 nw) {
  vec3 ids = vPbrIds, bw = vPbrBary;
  PbrS s;
  if (uPbrOn < 0.5) { s.a = vec3(1.0); s.h = 0.5; s.n = nw; s.r = 0.85; s.m = 0.0; return s; }
  if (ids.x == ids.y && ids.y == ids.z) s = pbrSample(ids.x, vPbrP, nw, 1.0);
  else if (uPbrTri < 0.5) {
    float L = bw.x >= bw.y && bw.x >= bw.z ? ids.x : bw.y >= bw.z ? ids.y : ids.z;
    s = pbrSample(L, vPbrP, nw, 1.0);
  } else {
    float wx = bw.x + (ids.y == ids.x ? bw.y : 0.0) + (ids.z == ids.x ? bw.z : 0.0);
    float wy = ids.y == ids.x ? 0.0 : bw.y + (ids.z == ids.y ? bw.z : 0.0);
    float wz = ids.z == ids.x || ids.z == ids.y ? 0.0 : bw.z;
    s = pbrSample(ids.x, vPbrP, nw, 1.0);
    vec3 k = vec3(wx * (s.h + 0.25), 0.0, 0.0);
    PbrS s2 = s, s3 = s;
    if (wy > 0.0) { s2 = pbrSample(ids.y, vPbrP, nw, 1.0); k.y = wy * (s2.h + 0.25); }
    if (wz > 0.0) { s3 = pbrSample(ids.z, vPbrP, nw, 1.0); k.z = wz * (s3.h + 0.25); }
    k = k * k; k = k * k; k /= (k.x + k.y + k.z);
    s.a = s.a * k.x + s2.a * k.y + s3.a * k.z;
    s.h = s.h * k.x + s2.h * k.y + s3.h * k.z;
    s.r = s.r * k.x + s2.r * k.y + s3.r * k.z;
    s.m = s.m * k.x + s2.m * k.y + s3.m * k.z;
    s.n = normalize(s.n * k.x + s2.n * k.y + s3.n * k.z);
    ids.x = k.x >= k.y && k.x >= k.z ? ids.x : k.y >= k.z ? ids.y : ids.z;
  }
  // (vPbrMisc: x the mesh's occlusion, y metres above the ground, z char, w wet)
  pbrWeather(s, ids.x, vPbrP, nw, vPbrMisc.x, vPbrMisc.y, 1.0, 1.0);
  float ch = vPbrMisc.z;
  if (ch > 0.02) {
    PbrS c = pbrSample(PBR_CHAR, vPbrP, nw, 1.0);
    // (the vertex colour, which multiplies the albedo after this, carries no char: the char's own albedo)
    s.a = mix(s.a, c.a / max(vColor.rgb, vec3(0.05)), ch);
    s.r = mix(s.r, c.r, ch);
    s.n = normalize(mix(s.n, c.n, ch));
    s.h = mix(s.h, c.h, ch);
    s.m *= 1.0 - ch;
  }
  // wet: a sheen, water standing in the hollows first
  float wet = vPbrMisc.w;
  if (wet > 0.01) {
    float pool = smoothstep(0.6, 1.0, wet + (0.5 - s.h) * 0.8);
    s.r = mix(s.r, 0.12, wet) * (1.0 - 0.7 * pool);
    s.n = normalize(mix(s.n, nw, pool));
  }
  return s;
}`
    : `
PbrS pbrMain(vec3 nw) {
  PbrS s;
  ${useUv ? `{
    // the mesh's uv, in metres: one projection
    int li = int(uPbrLayer + 0.5);
    vec2 uv = vPbrUv / (uPbrTile[li] * uPbrScale);
    if (uPbrReady < 0.5) { s.a = uPbrBase[li]; s.h = 0.5; s.n = nw; s.r = 0.85; s.m = 0.0; }
    else {
      vec4 A, B;
      pbrTap(uv, dFdx(uv), dFdy(uv), uPbrLayer, A, B);
      s.a = A.rgb; s.h = A.a; s.r = B.z; s.m = B.w;
      vec3 tn = vec3(B.xy * 2.0 - 1.0, 0.0); tn.z = sqrt(max(0.0, 1.0 - dot(tn.xy, tn.xy)));
      // (the tangent frame from the screen-space derivatives)
      vec3 dp1 = dFdx(vPbrP), dp2 = dFdy(vPbrP);
      vec2 du1 = dFdx(uv), du2 = dFdy(uv);
      vec3 T = normalize(dp1 * du2.y - dp2 * du1.y);
      vec3 Bt = normalize(cross(nw, T));
      T = cross(Bt, nw);
      s.n = normalize(T * tn.x + Bt * tn.y + nw * tn.z);
    }
  }` : 's = pbrSample(uPbrLayer, vPbrP, nw, uPbrScale);'}
  s.n = normalize(mix(nw, s.n, uPbrNrm));
  vec3 pw = ${objSpace ? '(modelMatrix * vec4(vPbrP, 1.0)).xyz' : 'vPbrP'};
  vec3 nWorld = ${objSpace ? 'normalize(mat3(modelMatrix) * nw)' : 'nw'};
  pbrWeather(s, uPbrLayer, pw, nWorld, 1.0, pw.y - uPbrGroundY, uPbrWeather.x, uPbrWeather.y);
  s.a *= uPbrTint;
  s.r *= uPbrRough;
  if (uPbrMetal >= 0.0) s.m = uPbrMetal;
  return s;
}`;
  const toView = objSpace ? 'normalize((viewMatrix * vec4(mat3(modelMatrix) * pbr.n, 0.0)).xyz)' : 'normalize((viewMatrix * vec4(pbr.n, 0.0)).xyz)';
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
varying vec3 vPbrP;
varying vec3 vPbrN;
${useUv ? 'varying vec2 vPbrUv;' : ''}
${voxel ? 'flat varying vec3 vPbrIds;\nvarying vec3 vPbrBary;\nvarying vec4 vPbrMisc;' : ''}
${uniformsMesh}`,
    )
    .replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>
${PBR_GLSL}
${main}`)
    .replace(
      '#include <map_fragment>',
      `#include <map_fragment>
vec3 pbrNw = normalize(vPbrN) * (gl_FrontFacing ? 1.0 : -1.0);
PbrS pbr = pbrMain(pbrNw);
diffuseColor.rgb *= pbr.a;
float pbrAO = mix(1.0, smoothstep(0.0, 0.7, pbr.h), uPbrInfo[${voxel ? 'int(vPbrIds.x + 0.5)' : 'int(uPbrLayer + 0.5)'}].x * ${voxel ? 'uPbrOn' : '1.0'})${voxel ? ' * mix(0.35, 1.0, vPbrMisc.x)' : ''};`,
    )
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor *= pbr.r;')
    .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = pbr.m;')
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\nnormal = ${toView};`)
    .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= pbrAO;\nreflectedLight.indirectSpecular *= pbrAO;');
}

const toColor = (c) => (c == null ? new THREE.Color(1, 1, 1) : c.isColor ? c.clone() : Array.isArray(c) ? new THREE.Color().setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace) : new THREE.Color(c));
const compileFns = new Map();
/** One onBeforeCompile per variant (space × uv), shared by every material of it: one program each. */
function compileFn(space, useUv) {
  const key = `${space}|${useUv}`;
  if (!compileFns.has(key)) {
    const fn = function (shader) {
      Object.assign(shader.uniforms, this.userData.pbrUniforms);
      injectPBR(shader, 'mesh', space, useUv);
    };
    compileFns.set(key, fn);
  }
  return compileFns.get(key);
}

/** A material of the library: see the top of this file. */
export function material(name, opts = {}) {
  const k = PBR[name];
  if (k === undefined) throw new Error(`pbr.material: no material '${name}' (one of: ${PBR_NAMES.join(', ')})`);
  const l = PBR_LAYERS[k];
  const glass = name === 'glass';
  const m = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 1,
    metalness: 1,
    transparent: opts.transparent ?? glass,
    opacity: opts.opacity ?? (glass ? 0.3 : 1),
    side: opts.side ?? THREE.FrontSide,
    depthWrite: !(opts.transparent ?? glass),
  });
  m.name = `pbr:${name}`;
  m.userData.pbr = name;
  m.userData.pbrUniforms = {
    uPbrLayer: { value: k },
    uPbrScale: { value: opts.scale ?? 1 },
    uPbrRough: { value: opts.roughness ?? 1 },
    uPbrMetal: { value: opts.metalness ?? -1 },
    uPbrNrm: { value: opts.normalScale ?? 1 },
    uPbrGroundY: { value: opts.groundY ?? -1e6 },
    uPbrTint: { value: toColor(opts.color) },
    uPbrWeather: { value: new THREE.Vector2(opts.dirt ?? 1, opts.moss ?? 1) },
  };
  const space = opts.space === 'object' ? 'object' : 'world';
  const useUv = !!opts.uv;
  m.onBeforeCompile = compileFn(space, useUv);
  m.customProgramCacheKey = () => `pbr|${space}|${useUv}`;
  // (metalness 1 above: the shader's own value takes its place; for one with no metal parts it is 0)
  if (!l.metal && opts.metalness == null) m.userData.pbrUniforms.uPbrMetal.value = -1;
  return m;
}
