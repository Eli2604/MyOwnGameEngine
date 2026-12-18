import * as THREE from 'three';
import { MAT } from '../sim/materials.js';
import { waterAt } from '../sim/shake.js';
import { waterStirAt } from '../sim/stirrers.js';
import { patchShader } from './shaderPatch.js';
import { mat, matUnique } from './materials.js';
import { addUnderwater } from './waterSurface.js';
import { cullDynamic } from './culling.js';
import { SEABED_KINDS } from './seabed/index.js';
import { SEABED_TIERS, coverLod, lodMatrix } from './coverLod.js';
import { tuft, coralGeometries, CORAL_SHAPES, mottle } from './reefMeshes.js';

/**
 * The undersea grounds dressed (the Terrain editor's kelp, sea grass, seaweed and coral, PLAN3 CW;
 * a painted reef's bed, PLAN3 HG): on a bed of them under water, what grows there drawn standing up
 * from it, where the voxels alone were a flat tinted floor.
 *
 *  - blades (BLADES), in tufts of many from one base (render/reefMeshes.js tuft: narrow, tapering,
 *    curved and leaning, green to olive and brown, lighter at the tip, a little light through them):
 *    kelp's tall fronds, up to most of the water's depth; on a sea-grass bed eelgrass (20-60 cm,
 *    blades 6-10 mm) and turtle grass (18-35 cm, 9-12 mm) mixed patch by patch; seaweed; on coral
 *    a colony of sea whips now and then (stiff rods, purple, yellow or red);
 *  - coral, grown from the rock (render/reefMeshes.js): brain corals, staghorns, table corals and
 *    sea fans (set across the current), smooth, in their colours (pink, orange, ochre, violet);
 *  - on a reef's bed (world.seaSpawns with `bed`: a painted reef, models/reef.js) by its zones (the
 *    bed's material: coral the crest, white sand the flat, sea grass the meadow, kelp and rock the
 *    slope): shells (cowries, conches, clams, scallops, urchins' tests), coral rubble, sponges and
 *    stones, each kind one instanced mesh (render/seabed: one small file a kind).
 *
 * The blades move with the water, not with a fixed swell: they lean downstream in the local current
 * (world.sea.current, and a river's or a whirlpool's where the eye is: sim/stirrers.js waterStirAt),
 * the faster the further, fluttering; and swing back and forth with the waves' surge (the biggest
 * wave's orbit at the bed, more in shallow water: a / sinh(k·depth)), each blade by its own
 * stiffness (kelp and eelgrass limp, turtle grass less, a sea whip stiff). Its offset is reckoned in
 * the world's frame and turned into the blade's own (inverse(mat3(instanceMatrix))).
 *
 * Levels of detail (render/coverLod.js, the tier's `seabed`): the tufts in full near the eye (10
 * blades of 4 rows), a share of them 5 blades of 2 rows further, a smaller share 3 of 1 further
 * still; the coral heads (instanced by shape: brain, staghorn, table, fan) in full within
 * `coralNear` m, `coralFrac` of them simpler to `coralFar` m (each shape's coarser mesh), none past it; the bed's things within `bed` m. Refilled in 8 m cells when the eye has moved ~2 m.
 *
 *   undersea(world, opts) -> { blades: [{ x, y, z, h, w, yaw, kind, depth }], heads: [{ x, y, z, s, yaw, colour }],
 *                              bed: [{ x, y, z, s, yaw, tilt, kind, colour }] }
 *     where they stand (seeded by the place: the same every build); capped (opts.max).
 *   const D = new UnderseaDressing(parent); D.setWorld(world); D.update(time, world, eye, waves)
 */
export const BLADES = [
  // flex: 0 stiff .. 1 limp (how far the current and the surge bend it)
  { id: 'kelp', label: 'Kelp', colour: [0.36, 0.3, 0.1], flex: 1 },
  { id: 'eelgrass', label: 'Eelgrass', colour: [0.2, 0.42, 0.14], flex: 0.9 },
  { id: 'turtleGrass', label: 'Turtle grass', colour: [0.27, 0.45, 0.16], flex: 0.6 },
  { id: 'seaweed', label: 'Seaweed', colour: [0.42, 0.34, 0.12], flex: 0.75 },
  { id: 'seaWhip', label: 'Sea whip', colour: [0.55, 0.25, 0.5], flex: 0.3 },
];
const B = Object.fromEntries(BLADES.map((b, k) => [b.id, k]));
const WHIP_COLOURS = [[0.55, 0.25, 0.5], [0.82, 0.62, 0.2], [0.75, 0.22, 0.18]];
// (the colours of a living reef: rose, orange, gold, violet, magenta, red, lime, teal, cream, peach, indigo, lavender)
const CORAL_COLOURS = [[0.95, 0.3, 0.45], [0.98, 0.5, 0.2], [0.99, 0.76, 0.22], [0.62, 0.32, 0.86], [0.85, 0.2, 0.5], [0.92, 0.18, 0.16], [0.55, 0.8, 0.32], [0.24, 0.72, 0.68], [0.96, 0.87, 0.72], [1.0, 0.64, 0.52], [0.38, 0.34, 0.82], [0.78, 0.55, 0.9]];
// (the corals by shape (render/reefMeshes.js CORAL_SHAPES order): w how common, size [min, max] m at ×1; table coral ×1.6 tall limit)
const CORAL_KINDS = [
  { w: 0.17, size: [0.4, 1.05], tall: 0.85 }, // brain
  { w: 0.17, size: [0.5, 1.15], tall: 0.85 }, // staghorn
  { w: 0.09, size: [0.65, 1.4], tall: 1.6 }, // table
  { w: 0.07, size: [0.5, 1.05], tall: 0.85 }, // fan
  { w: 0.17, size: [0.42, 0.98], tall: 0.85 }, // bush
  { w: 0.08, size: [0.4, 0.85], tall: 0.85 }, // tubes
  { w: 0.1, size: [0.5, 1.0], tall: 0.85 }, // leaf
  { w: 0.15, size: [0.45, 0.95], tall: 0.85 }, // finger
];
/** The coral shape at a number 0..1 by CORAL_KINDS' weights. */
function coralShapeAt(u) {
  let s = 0;
  for (let k = 0; k < CORAL_KINDS.length; k++) {
    s += CORAL_KINDS[k].w;
    if (u < s) return k;
  }
  return CORAL_KINDS.length - 1;
}
// (the bed's things a m² at most, before their zone's share: shells, rubble, sponges, stones)
const BED_DENSITY = { cowrie: 0.12, conch: 0.05, clam: 0.08, scallop: 0.1, urchinTest: 0.06, rubble: 0.5, sponge: 0.07, stone: 0.18 };
const CELL = 8;
const hash = (a, b, c) => {
  let h = Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(c, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** The reef's zone of a bed's material (models/reef.js REEF_ZONES the other way round). */
const zoneOf = (m) => (m === MAT.coral ? 'crest' : m === MAT.whiteSand ? 'flat' : m === MAT.seagrass ? 'meadow' : 'slope');

export function undersea(world, { max = 16000, bedMax = 8000 } = {}) {
  const { nx, ny, nz, h, mat, colTop } = world;
  const blades = [], heads = [], bed = [];
  if (!colTop || !mat) return { blades, heads, bed };
  const ids = new Map([[MAT.kelp, 'kelp'], [MAT.seagrass, 'seagrass'], [MAT.seaweed, 'seaweed'], [MAT.coral, 'coral']].filter(([m]) => m != null));
  const reefs = (world.seaSpawns ?? []).filter((s) => s.bed && s.box);
  if (!ids.size && !reefs.length) return { blades, heads, bed };
  const cur = world.sea?.current ?? [0.05, 0.02];
  const inReef = (x, z) => reefs.some((s) => x >= s.box[0] && x <= s.box[2] && z >= s.box[1] && z <= s.box[3]);
  for (let cz = 0; cz < nz; cz++)
    for (let cx = 0; cx < nx; cx++) {
      // the bed: the column's highest solid that is not water
      let y = colTop[cx + nx * cz];
      let m = 0;
      for (; y >= 0; y--) {
        m = mat[cx + nx * (y + ny * cz)];
        if (m && m !== MAT.water) break;
      }
      if (!m || y < 0) continue;
      const kind = ids.get(m) ?? null;
      const x0 = cx * h, z0 = cz * h, bedY = (y + 1) * h;
      const reef = reefs.length && inReef(x0 + h / 2, z0 + h / 2);
      if (!kind && !reef) continue;
      const wa = waterAt(world, x0 + h / 2, z0 + h / 2);
      if (!wa || wa.y < bedY + 0.1) continue;
      const depth = wa.y - bedY;
      const r = (k) => hash(cx, cz, k);
      if (kind === 'coral') {
        // (corals grown from the rock, in colonies: a patch of a few metres favours one shape and a few colours,
        // and about its columns a head or two stand, not out of the water; render/reefMeshes.js coralGeometries)
        const gx = Math.floor(x0 / 3), gz = Math.floor(z0 / 3);
        const colonyShape = coralShapeAt(hash(gx, gz, 21)), colonyCol = Math.floor(hash(gx, gz, 22) * CORAL_COLOURS.length);
        if (r(1) < 0.62 * Math.min(1, h * h * 6.25)) {
          const many = 1 + (r(9) < 0.4 ? 1 : 0) + (r(19) < 0.2 ? 1 : 0);
          for (let k = 0; k < many && heads.length < max; k++) {
            const shape = r(12 + k * 7) < 0.62 ? colonyShape : coralShapeAt(r(12 + k * 7));
            const meta = CORAL_KINDS[shape];
            const sz = Math.min(depth * meta.tall, meta.size[0] + (meta.size[1] - meta.size[0]) * r(6 + k));
            const yaw = shape === 3 ? Math.atan2(cur[0], cur[1]) + (r(8 + k) - 0.5) * 0.6 : r(8 + k) * 6.283;
            const c = CORAL_COLOURS[r(10 + k) < 0.55 ? colonyCol : Math.floor(r(10 + k) * CORAL_COLOURS.length)], f = 0.82 + 0.3 * r(11 + k);
            heads.push({ x: x0 + h * (0.15 + 0.7 * r(2 + k)), y: bedY - 0.06, z: z0 + h * (0.15 + 0.7 * r(4 + k)), s: sz, yaw, colour: [c[0] * f, c[1] * f, c[2] * f], shape, branchy: shape === 1 });
          }
        }
        // (now and then a colony of sea whips among them: stiff rods, a metre at most)
        if (r(14) < 0.06 * h * h * 16 && blades.length < max && depth > 0.5)
          blades.push({ x: x0 + h * r(15), y: bedY - 0.04, z: z0 + h * r(16), h: Math.min(depth * 0.85, 0.4 + 0.6 * r(17)), w: 1.4 + 0.6 * r(18), yaw: r(19) * 6.283, kind: B.seaWhip, depth, colour: WHIP_COLOURS[Math.floor(r(13) * WHIP_COLOURS.length)] });
      } else if (kind) {
        // (tufts of blades from one base, render/reefMeshes.js tuft: w × its blades' width (9 mm) and spread)
        const kelp = kind === 'kelp';
        // (the sea grass and seaweed on about half their columns: their voxels a whole cover now, models/terrain.js, where they had gaps)
        const n = kelp ? (r(1) < 0.6 ? 1 : 0) : r(3) < (kind === 'seaweed' ? 0.6 : 0.55) ? Math.max(1, Math.round(h * h * 12 * (0.7 + 0.6 * r(1)))) : 0;
        for (let k = 0; k < n && blades.length < max; k++) {
          // (on a sea-grass bed eelgrass and turtle grass mixed, patch by patch)
          const sort = kelp ? B.kelp : kind === 'seaweed' ? B.seaweed : r(70 + k) < 0.35 + 0.5 * hash(cx >> 3, cz >> 3, 7) ? B.eelgrass : B.turtleGrass;
          const bh = kelp ? Math.min(depth * (0.82 + 0.15 * r(20 + k)), 6) : sort === B.eelgrass ? Math.min(depth * 0.9, 0.25 + 0.35 * r(20 + k)) : sort === B.turtleGrass ? Math.min(depth * 0.9, 0.18 + 0.17 * r(20 + k)) : Math.min(depth * 0.9, 0.25 + 0.4 * r(20 + k));
          const bw = kelp ? 7 + 4 * r(50 + k) : sort === B.eelgrass ? 0.6 + 0.4 * r(50 + k) : sort === B.turtleGrass ? 1 + 0.35 * r(50 + k) : 2 + 1 * r(50 + k);
          blades.push({ x: x0 + h * r(30 + k), y: bedY - 0.03, z: z0 + h * r(40 + k), h: bh, w: bw, yaw: r(60 + k) * 6.283, kind: sort, depth });
        }
      }
      if (reef) {
        // the reef's bed: its shells, rubble, sponges and stones by its zone (a few to a column at most)
        const zone = zoneOf(m);
        SEABED_KINDS.forEach((K, j) => {
          const p = (BED_DENSITY[K.id] ?? 0.1) * (K.zones[zone] ?? 0) * h * h;
          if (!(r(100 + j) < p) || bed.length >= bedMax) return;
          const s = K.size[0] + (K.size[1] - K.size[0]) * r(120 + j);
          if (s > depth * 0.8) return;
          const c = K.colours[Math.floor(r(140 + j) * K.colours.length)], f = 0.85 + 0.25 * r(160 + j);
          bed.push({ x: x0 + h * r(180 + j), y: bedY - 0.03 - 0.12 * s, z: z0 + h * r(200 + j), s, yaw: r(220 + j) * 6.283, tilt: (r(240 + j) - 0.5) * 0.5, kind: j, colour: [c[0] * f, c[1] * f, c[2] * f] });
        });
      }
    }
  return { blades, heads, bed };
}

const SWAY_HEAD = `uniform float uSeaT, uSurgeT;
uniform vec2 uCur;
uniform vec4 uSurge;
attribute vec4 aBlade;
`; // aBlade x: its phase, y: flex (0 stiff .. 1 limp), z: the water's depth over its foot (m), w: unused
// (its tip's offset in the world: downstream in the current, the faster the further (saturating), fluttering; back and forth
// with the surge, the biggest wave's orbit at the bed; a little idle sway in still water; bent along its length, its tip the most,
// lowered by what it leans so its length is kept; turned into the blade's own frame)
const SWAY_GLSL = `
{
  float t = clamp(position.y, 0.0, 1.0);
  vec3 ip = instanceMatrix[3].xyz;
  float H = length(instanceMatrix[1].xyz);
  float flex = aBlade.y;
  float sp = length(uCur);
  vec2 cd = sp > 1e-4 ? uCur / sp : vec2(1.0, 0.0);
  float lean = (1.0 - exp(-sp * 3.0)) * flex;
  float flutter = sin(uSeaT * (1.1 + 2.2 * (1.0 - flex)) + aBlade.x + t * 2.5) * (0.06 + 0.25 * lean) * flex;
  float kk = max(uSurge.z, 1e-3);
  float orb = clamp(uSurge.w / max(sinh(kk * max(aBlade.z, 0.2)), 0.25), 0.0, 0.8);
  float surge = orb * cos(kk * dot(uSurge.xy, ip.xz) - sqrt(9.81 * kk) * uSurgeT);
  vec2 off = cd * (lean * 0.65 + flutter) * H + uSurge.xy * surge * flex;
  off += vec2(cos(aBlade.x * 3.0), sin(aBlade.x * 3.0)) * sin(uSeaT * 0.7 + aBlade.x) * 0.07 * H * flex;
  float l = length(off);
  if (l > 0.85 * H) off *= 0.85 * H / l;
  float bend = t * t;
  vec3 wo = vec3(off.x, -0.5 * dot(off, off) / max(H, 0.05), off.y) * bend;
  transformed += inverse(mat3(instanceMatrix)) * wo;
}`;

/**
 * A coral's look in the shader: its polyps, small cups over the whole colony (a dark mouth, a paler rim), in its own
 * frame so they grow with it and stay put as it sways; a brain coral's meandering ridges over them, its grooves
 * darker, a bump in the normal; both faded out where they would be finer than a pixel or two (no shimmer far off).
 * Then the water's look as the seagrass has it (render/waterSurface.js addUnderwater: caustics in the shallows, the
 * depth's colour, the murk), from its place in the world.
 */
function addCoralLook(m, brain) {
  patchShader(m, brain ? 'underseaDressing:brain' : 'underseaDressing:coral', (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCoralP;\nvarying vec3 vCoralW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCoralP = position;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
{
  vec4 cw = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  cw = instanceMatrix * cw;
  #endif
  vCoralW = (modelMatrix * cw).xyz;
}`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vCoralP;
varying vec3 vCoralW;
// (the polyps: a cell of a jittered grid ~2.2 cm across, its cup the distance to the cell's own centre)
vec3 polypHash(vec3 c) { return fract(sin(vec3(dot(c, vec3(127.1, 311.7, 74.7)), dot(c, vec3(269.5, 183.3, 246.1)), dot(c, vec3(113.5, 271.9, 124.6)))) * 43758.5453); }
float polyp(vec3 p) {
  vec3 q = p * 45.0, c = floor(q), f = fract(q);
  float d = 1.0;
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) for (int k = -1; k <= 1; k++) {
    vec3 o = vec3(float(i), float(j), float(k));
    d = min(d, length(o + 0.2 + 0.6 * polypHash(c + o) - f));
  }
  return d;
}
float coralPc = 1.0, coralPa = 0.0;
float coralAA(vec3 p, float scale) { return 1.0 - smoothstep(0.35, 1.0, length(fwidth(p)) * scale); }
${brain ? `float brainH(vec3 p) { return abs(sin(p.x * 38.0 + sin(p.z * 21.0) * 2.6 + sin(p.y * 29.0) * 1.4)); }` : ''}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  float pa = coralAA(vCoralP, 45.0);
  coralPa = pa;
  float pc = pa > 0.0 ? polyp(vCoralP) : 0.5;
  coralPc = pc;
  // (a cup's mouth dark, its rim a little paler; far off the colony's mean)
  diffuseColor.rgb *= mix(0.93, mix(0.62, 1.06, smoothstep(0.12, 0.34, pc)), pa);
  ${brain ? 'diffuseColor.rgb *= mix(0.86, 0.72 + 0.28 * smoothstep(0.15, 0.75, brainH(vCoralP)), coralAA(vCoralP, 38.0));' : ''}
}`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
{
  float hb = coralPc * 0.004 * coralPa${brain ? ' + brainH(vCoralP) * 0.012 * coralAA(vCoralP, 38.0)' : ''};
  vec2 dH = vec2(dFdx(hb), dFdy(hb));
  vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
  vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
  float det = dot(sx, r1);
  normal = normalize(abs(det) * normal - sign(det) * (dH.x * r1 + dH.y * r2));
}`,
      );
    // (the water's look: caustics on the colony in the shallows, the depth's colour and the murk)
    addUnderwater(sh, 'vCoralW');
  });
  m.customProgramCacheKey = () => (brain ? 'undersea-brain-v3' : 'undersea-coral-v1');
}

export class UnderseaDressing {
  constructor(parent) {
    this.group = new THREE.Group();
    this.group.name = 'undersea dressing';
    parent.add(this.group);
    this.uniforms = { uSeaT: { value: 0 }, uSurgeT: { value: 0 }, uCur: { value: new THREE.Vector2() }, uSurge: { value: new THREE.Vector4(1, 0, 0.1, 0) } };
    // the blades' three levels: tufts of 10 blades of 4 rows, of 5 of 2, of 3 of 1 (render/reefMeshes.js)
    this.bladeGeos = [tuft(0), tuft(1), tuft(2)];
    this.bladeGeo = this.bladeGeos[0];
    this.bladeMat = matUnique('foliage', { color: 0xffffff, vertexColors: true, rough: 0.6, side: THREE.DoubleSide, rain: 0 });
    patchShader(this.bladeMat, 'underseaDressing:87', (sh) => {
      Object.assign(sh.uniforms, this.uniforms);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\n' + SWAY_HEAD + '\nvarying vec3 vBladeW;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + SWAY_GLSL)
        .replace(
          '#include <project_vertex>',
          `#include <project_vertex>
{
  vec4 bw = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  bw = instanceMatrix * bw;
  #endif
  vBladeW = (modelMatrix * bw).xyz;
}`,
        );
      // (thin leaves let the light through: a little of their own colour glows, more at the paler tips)
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBladeW;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.22;');
      // (the water's look: caustics on the leaves in the shallows, the depth's colour and the murk)
      addUnderwater(sh, 'vBladeW');
    });
    this.bladeMat.customProgramCacheKey = () => 'undersea-blade-v4';
    // the corals by shape, each full and simpler (render/reefMeshes.js): brain, staghorn, table, fan, bush, tubes, leaf, finger
    this.coralGeos = coralGeometries();
    this.coralMat = matUnique('organic', { color: 0xffffff, vertexColors: true, rough: 0.72, rain: 0, side: THREE.DoubleSide });
    addCoralLook(this.coralMat, false);
    // (a brain coral: meandering ridges over the polyps, its grooves darker)
    this.brainMat = matUnique('organic', { color: 0xffffff, vertexColors: true, rough: 0.72, rain: 0, side: THREE.DoubleSide });
    addCoralLook(this.brainMat, true);
    // the bed's things: one geometry a kind (render/seabed), made once, its colour over it (spots, bands, ribs)
    this.bedGeos = SEABED_KINDS.map((K) => mottle(K.geometry(), K.id));
    this.bedMat = mat('organic', { color: 0xffffff, vertexColors: true, rough: 0.5, rain: 0 });
    this.tier = SEABED_TIERS.medium;
    this.meshes = [];
    this.lodMeshes = [];
    this.stats = { blades: 0, heads: 0, bed: 0 };
  }

  /** The quality tier (render/view.js setQuality): the blades' bands and the bed's reach (render/quality.js seabed). */
  setQuality(preset) {
    this.tier = SEABED_TIERS[preset?.name] ?? SEABED_TIERS.medium;
    this.last = null;
  }

  setWorld(world) {
    this.clear();
    this.world = world;
    this.last = null;
    if (!world) return;
    const { blades, heads, bed } = undersea(world);
    this.stats = { blades: blades.length, heads: heads.length, bed: bed.length };
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color(), e = new THREE.Euler();
    // the blades and the bed's things: each its matrix, colour and number, in 8 m cells (drawn by distance: refill)
    const cells = new Map();
    const put = (list, it) => {
      const key = Math.floor(it.x / CELL) + ',' + Math.floor(it.z / CELL);
      let C = cells.get(key);
      if (!C) cells.set(key, (C = { blades: [], bed: [], heads: [] }));
      C[list].push(it);
    };
    blades.forEach((b, k) => {
      const K = BLADES[b.kind];
      c.setRGB(...(b.colour ?? K.colour)).multiplyScalar(0.8 + 0.4 * hash(k, 3, 9));
      put('blades', { x: b.x, y: b.y, z: b.z, m: Float32Array.from(m.compose(p.set(b.x, b.y, b.z), q.setFromAxisAngle(up, b.yaw), s.set(b.w, b.h, b.w)).elements), c: [c.r, c.g, c.b], a: [b.yaw * 3.1 + b.x * 0.7, K.flex * (0.85 + 0.3 * hash(k, 5, 2)), b.depth ?? 1, 0], h: hash(k, 11, 4) });
    });
    bed.forEach((o) => {
      e.set(o.tilt, o.yaw, o.tilt * 0.6, 'YXZ');
      put('bed', { x: o.x, y: o.y, z: o.z, kind: o.kind, m: Float32Array.from(m.compose(p.set(o.x, o.y, o.z), q.setFromEuler(e), s.setScalar(o.s)).elements), c: o.colour });
    });
    heads.forEach((H, k) => {
      c.setRGB(...H.colour);
      put('heads', { x: H.x, y: H.y, z: H.z, shape: H.shape, m: Float32Array.from(m.compose(p.set(H.x, H.y, H.z), q.setFromAxisAngle(up, H.yaw), s.setScalar(H.s)).elements), c: [c.r, c.g, c.b], h: hash(k, 13, 6) });
    });
    this.cells = cells;
    // the blades' three meshes (as many as there are blades at most), the bed's one a kind
    if (blades.length)
      this.bladeMeshes = this.bladeGeos.map((g0, band) => {
        const geo = g0.clone();
        geo.setAttribute('aBlade', new THREE.InstancedBufferAttribute(new Float32Array(blades.length * 4), 4));
        const M = new THREE.InstancedMesh(geo, this.bladeMat, blades.length);
        M.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(blades.length * 3).fill(1), 3);
        M.count = 0;
        M.name = 'undersea-blades-' + ['near', 'mid', 'far'][band];
        cullDynamic(M, { pad: 3 }); // (the blades sway at their tips in the shader: kelp by metres)
        this.add(M, true);
        return M;
      });
    else this.bladeMeshes = [];
    this.bedMeshes = SEABED_KINDS.map((K, j) => {
      const n = bed.filter((o) => o.kind === j).length;
      if (!n) return null;
      const M = new THREE.InstancedMesh(this.bedGeos[j], this.bedMat, n);
      M.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3);
      M.count = 0;
      M.name = 'seabed-' + K.id;
      cullDynamic(M, { pad: 0.3 });
      this.add(M, true);
      return M;
    });
    // the coral heads: a mound and a branching clump, each in full near and simpler further (refilled with the blades)
    this.headMeshes = CORAL_SHAPES.map((shape, j) => {
      const n = heads.filter((H) => H.shape === j).length;
      if (!n) return null;
      return this.coralGeos[shape].map((g, lvl) => {
        const M = new THREE.InstancedMesh(g, shape === 'brain' ? this.brainMat : this.coralMat, n);
        M.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3);
        M.count = 0;
        M.name = 'undersea-coral-' + shape + (lvl ? '-low' : '');
        cullDynamic(M, { pad: 0.3 });
        this.add(M, true);
        return M;
      });
    });
  }

  add(M, lod = false) {
    M.castShadow = false;
    M.receiveShadow = true;
    M.visible = !lod;
    this.group.add(M);
    this.meshes.push(M);
    if (lod) this.lodMeshes.push(M);
  }

  /**
   * Every frame: the sea's time; the current where the eye is (world.sea.current and a river's or a
   * whirlpool's there), eased; the waves' surge (render/ocean.js SEA_WAVES: the biggest wave); and
   * when the eye has moved ~2 m, the blades and the bed's things within reach refilled.
   */
  update(time, world = this.world, eye = null, waves = null) {
    const U = this.uniforms;
    const dt = this.t0 == null ? Infinity : Math.max(0, time - this.t0);
    this.t0 = time;
    U.uSeaT.value = time % 600;
    // the current
    const c = world?.sea?.current ?? [0.05, 0.02];
    let cx = c[0], cz = c[1];
    if (world && eye && (world.rivers?.length || world.stirrers?.length || world.puddles?.vx)) {
      const r = waterStirAt(world, eye[0], eye[2], (this._cur ??= [0, 0]));
      cx += r[0];
      cz += r[1];
    }
    const k = dt === Infinity ? 1 : 1 - Math.exp(-dt * 1.5);
    U.uCur.value.x += (cx - U.uCur.value.x) * k;
    U.uCur.value.y += (cz - U.uCur.value.y) * k;
    // the surge: the biggest of the sea's waves (none: no sea drawn)
    let best = null;
    if (waves?.uSeaOn?.value) for (const w of waves.uWaves.value) if (w.z > 0 && w.w > (best?.w ?? 0)) best = w;
    if (best) U.uSurge.value.set(best.x, best.y, best.z, best.w), (U.uSurgeT.value = waves.uTime.value);
    else U.uSurge.value.w = 0;
    if (eye && this.cells && (!this.last || Math.hypot(eye[0] - this.last[0], eye[1] - this.last[1], eye[2] - this.last[2]) > 2)) {
      this.last = [eye[0], eye[1], eye[2]];
      this.refill(eye);
    }
  }

  /** The blades in their bands and the bed's things within reach of the eye (render/coverLod.js). */
  refill(eye) {
    const t0 = performance.now();
    const T = this.tier;
    const BM = this.bladeMeshes, DM = this.bedMeshes;
    const n = [0, 0, 0], nb = DM.map(() => 0), nh = CORAL_SHAPES.map(() => [0, 0]);
    // (the coral heads: all in full within coralNear m, coralFrac of them a simpler head to coralFar m, none past it: the tier's)
    const TH = { near: T.coralNear, mid: T.coralFar, far: T.coralFar + 1e-3, midFrac: T.coralFrac, farFrac: 0 };
    const R = Math.max(T.far, T.bed, T.coralFar);
    const cx0 = Math.floor((eye[0] - R) / CELL), cx1 = Math.floor((eye[0] + R) / CELL);
    const cz0 = Math.floor((eye[2] - R) / CELL), cz1 = Math.floor((eye[2] + R) / CELL);
    for (let cz = cz0; cz <= cz1; cz++)
      for (let cx = cx0; cx <= cx1; cx++) {
        const C = this.cells.get(cx + ',' + cz);
        if (!C) continue;
        for (const it of C.blades) {
          const d = Math.hypot(it.x - eye[0], (it.y - eye[1]) * 0.5, it.z - eye[2]);
          const L = coverLod(d, it.h, T);
          if (!L) continue;
          const M = BM[L.band], i = n[L.band]++;
          const A = M.instanceMatrix.array;
          A.set(it.m, i * 16);
          lodMatrix(A, i * 16, L);
          M.instanceColor.array.set(it.c, i * 3);
          M.geometry.attributes.aBlade.array.set(it.a, i * 4);
        }
        for (const it of C.heads) {
          const d = Math.hypot(it.x - eye[0], (it.y - eye[1]) * 0.5, it.z - eye[2]);
          const L = coverLod(d, it.h, TH);
          if (!L) continue;
          const lvl = L.band ? 1 : 0, M = this.headMeshes[it.shape][lvl], i = nh[it.shape][lvl]++;
          M.instanceMatrix.array.set(it.m, i * 16);
          lodMatrix(M.instanceMatrix.array, i * 16, L);
          M.instanceColor.array.set(it.c, i * 3);
        }
        for (const it of C.bed) {
          const d = Math.hypot(it.x - eye[0], (it.y - eye[1]) * 0.5, it.z - eye[2]);
          if (d > T.bed) continue;
          const M = DM[it.kind], i = nb[it.kind]++;
          const A = M.instanceMatrix.array;
          A.set(it.m, i * 16);
          const f = Math.min(1, (T.bed - d) / (T.bed * 0.15));
          if (f < 1) for (const k of [0, 1, 2, 4, 5, 6, 8, 9, 10]) A[i * 16 + k] *= f;
          M.instanceColor.array.set(it.c, i * 3);
        }
      }
    const done = (M, k) => {
      M.count = k;
      M.visible = k > 0;
      if (!k) return;
      M.instanceMatrix.needsUpdate = true;
      M.instanceColor.needsUpdate = true;
      if (M.geometry.attributes.aBlade) M.geometry.attributes.aBlade.needsUpdate = true;
    };
    BM.forEach((M, b) => done(M, n[b]));
    DM.forEach((M, j) => M && done(M, nb[j]));
    this.headMeshes.forEach((L, b) => L?.forEach((M, lvl) => done(M, nh[b][lvl])));
    this.stats = { ...this.stats, near: n[0], mid: n[1], far: n[2], bedDrawn: nb.reduce((a, b) => a + b, 0), headsDrawn: nh.flat().reduce((a, b) => a + b, 0), refillMs: performance.now() - t0 };
  }

  clear() {
    for (const M of this.meshes) {
      this.group.remove(M);
      if (![...Object.values(this.coralGeos).flat(), ...this.bedGeos].includes(M.geometry)) M.geometry.dispose();
      M.dispose();
    }
    this.meshes = [];
    this.lodMeshes = [];
    this.bladeMeshes = [];
    this.bedMeshes = [];
    this.headMeshes = [];
    this.cells = null;
  }
}
