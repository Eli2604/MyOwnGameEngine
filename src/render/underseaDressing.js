import * as THREE from 'three';
import { MAT } from '../sim/materials.js';
import { waterAt } from '../sim/shake.js';
import { waterStirAt } from '../sim/stirrers.js';
import { patchShader } from './shaderPatch.js';
import { mat, matUnique } from './materials.js';
import { cullDynamic } from './culling.js';
import { SEABED_KINDS } from './seabed/index.js';
import { SEABED_TIERS, coverLod, lodMatrix } from './coverLod.js';

/**
 * The undersea grounds dressed (the Terrain editor's kelp, sea grass, seaweed and coral, PLAN3 CW;
 * a painted reef's bed, PLAN3 HG): on a bed of them under water, what grows there drawn standing up
 * from it, where the voxels alone were a flat tinted floor.
 *
 *  - blades (BLADES): kelp's tall ribbons, up to most of the water's depth; on a sea-grass bed
 *    eelgrass (long thin ribbons) and turtle grass (short broad straps); seaweed's tufts; on coral
 *    a sea whip now and then (a stiff rod, purple, yellow or red);
 *  - coral: clumps of rounded heads and branches in their colours (pink, orange, ochre, violet);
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
 * Levels of detail (render/coverLod.js, the tier's `seabed`): the blades in full near the eye (a
 * ribbon of 6 rows), a share of them a ribbon of 2 rows further, a smaller share one row (a card)
 * further still; the coral heads (instanced by shape: a mound, a branching clump) in full within
 * `coralNear` m, `coralFrac` of them simpler to `coralFar` m (a mound of 20 triangles, three
 * four-sided fingers), none past it; the bed's things within `bed` m. Refilled in 8 m cells when the eye has moved ~2 m.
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
const CORAL_COLOURS = [[0.86, 0.42, 0.48], [0.93, 0.55, 0.25], [0.78, 0.66, 0.34], [0.58, 0.42, 0.7], [0.9, 0.78, 0.62]];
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
        // (a head or two a column, a few tens of centimetres, not out of the water)
        const n = 1 + (r(1) < 0.5 ? 1 : 0);
        for (let k = 0; k < n && heads.length < max; k++)
          heads.push({ x: x0 + h * r(2 + k), y: bedY - 0.02, z: z0 + h * r(4 + k), s: Math.min(depth * 0.8, 0.18 + 0.3 * r(6 + k)), yaw: r(8 + k) * 6.283, colour: CORAL_COLOURS[Math.floor(r(10 + k) * CORAL_COLOURS.length)], branchy: r(12 + k) < 0.45 });
        // (now and then a sea whip among them: a stiff rod, a metre at most)
        if (r(14) < 0.1 * h * h * 16 && blades.length < max && depth > 0.5)
          blades.push({ x: x0 + h * r(15), y: bedY - 0.02, z: z0 + h * r(16), h: Math.min(depth * 0.85, 0.4 + 0.6 * r(17)), w: 0.018 + 0.01 * r(18), yaw: r(19) * 6.283, kind: B.seaWhip, depth, colour: WHIP_COLOURS[Math.floor(r(13) * WHIP_COLOURS.length)] });
      } else if (kind) {
        const kelp = kind === 'kelp';
        const n = kelp ? (r(1) < 0.6 ? 1 : 2) : 3 + Math.floor(r(1) * 3);
        for (let k = 0; k < n && blades.length < max; k++) {
          // (on a sea-grass bed eelgrass and turtle grass mixed, patch by patch)
          const sort = kelp ? B.kelp : kind === 'seaweed' ? B.seaweed : r(70 + k) < 0.35 + 0.5 * hash(cx >> 3, cz >> 3, 7) ? B.eelgrass : B.turtleGrass;
          const bh = kelp ? Math.min(depth * (0.82 + 0.15 * r(20 + k)), 6) : sort === B.eelgrass ? Math.min(depth * 0.9, 0.3 + 0.5 * r(20 + k)) : sort === B.turtleGrass ? Math.min(depth * 0.9, 0.15 + 0.2 * r(20 + k)) : Math.min(depth * 0.9, 0.25 + 0.4 * r(20 + k));
          const bw = kelp ? 0.09 + 0.06 * r(50 + k) : sort === B.eelgrass ? 0.02 + 0.01 * r(50 + k) : sort === B.turtleGrass ? 0.035 + 0.015 * r(50 + k) : 0.025 + 0.015 * r(50 + k);
          blades.push({ x: x0 + h * r(30 + k), y: bedY - 0.02, z: z0 + h * r(40 + k), h: bh, w: bw, yaw: r(60 + k) * 6.283, kind: sort, depth });
        }
      }
      if (reef) {
        // the reef's bed: its shells, rubble, sponges and stones by its zone (a few to a column at most)
        const zone = zoneOf(m);
        SEABED_KINDS.forEach((K, j) => {
          const p = (BED_DENSITY[K.id] ?? 0.1) * (K.zones[zone] ?? 0) * h * h;
          if (!(r(100 + j) < p) || bed.length >= bedMax) return;
          const s = K.size[0] + (K.size[1] - K.size[0]) * r(120 + j) ** 1.5;
          if (s > depth * 0.8) return;
          const c = K.colours[Math.floor(r(140 + j) * K.colours.length)], f = 0.85 + 0.25 * r(160 + j);
          bed.push({ x: x0 + h * r(180 + j), y: bedY - 0.01, z: z0 + h * r(200 + j), s, yaw: r(220 + j) * 6.283, tilt: (r(240 + j) - 0.5) * 0.5, kind: j, colour: [c[0] * f, c[1] * f, c[2] * f] });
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

/** A blade's ribbon: 1 m tall, 1 m wide (scaled per instance), its foot at 0, `rows` rows. */
export function ribbon(rows) {
  return new THREE.PlaneGeometry(1, 1, 1, rows).translate(0, 0.5, 0);
}

export class UnderseaDressing {
  constructor(parent) {
    this.group = new THREE.Group();
    this.group.name = 'undersea dressing';
    parent.add(this.group);
    this.uniforms = { uSeaT: { value: 0 }, uSurgeT: { value: 0 }, uCur: { value: new THREE.Vector2() }, uSurge: { value: new THREE.Vector4(1, 0, 0.1, 0) } };
    // the blades' three levels: a ribbon of 6 rows, of 2, of 1
    this.bladeGeos = [ribbon(6), ribbon(2), ribbon(1)];
    this.bladeGeo = this.bladeGeos[0];
    this.bladeMat = matUnique('foliage', { color: 0xffffff, rough: 0.7, side: THREE.DoubleSide, rain: 0 });
    patchShader(this.bladeMat, 'underseaDressing:87', (sh) => {
      Object.assign(sh.uniforms, this.uniforms);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + SWAY_HEAD).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + SWAY_GLSL);
    });
    this.bladeMat.customProgramCacheKey = () => 'undersea-blade-v2';
    // a coral head: a lumpy rounded mound; a branchy one: a few stubby fingers
    this.headGeo = new THREE.IcosahedronGeometry(0.5, 1).scale(1, 0.7, 1).translate(0, 0.3, 0);
    {
      const p = this.headGeo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const k = 1 + 0.18 * Math.sin(p.getX(i) * 13 + p.getZ(i) * 7) * Math.sin(p.getY(i) * 11);
        p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
      }
      this.headGeo.computeVertexNormals();
    }
    const fingers = [];
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      const f = new THREE.CylinderGeometry(0.05, 0.09, 0.8 + 0.2 * (k % 2), 6).translate(0, 0.4, 0);
      f.rotateZ(k ? 0.45 : 0).rotateY(a);
      fingers.push(f);
    }
    this.branchGeo = mergeList(fingers);
    // (their simpler levels, further off: a plain mound of 20 triangles; three fingers of four sides)
    this.headLow = new THREE.IcosahedronGeometry(0.5, 0).scale(1, 0.7, 1).translate(0, 0.3, 0);
    this.branchLow = mergeList([0, 1, 2].map((k) => new THREE.CylinderGeometry(0.06, 0.1, 0.9, 4, 1, true).translate(0, 0.45, 0).rotateZ(k ? 0.45 : 0).rotateY((k / 3) * Math.PI * 2)));
    this.coralMat = mat('organic', { color: 0xffffff, rough: 0.85, rain: 0 });
    // the bed's things: one geometry a kind (render/seabed), made once; shells glossier than the coral
    this.bedGeos = SEABED_KINDS.map((K) => K.geometry());
    this.bedMat = mat('organic', { color: 0xffffff, rough: 0.55, rain: 0 });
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
      put('blades', { x: b.x, y: b.y, z: b.z, m: Float32Array.from(m.compose(p.set(b.x, b.y, b.z), q.setFromAxisAngle(up, b.yaw), s.set(b.w, b.h, 1)).elements), c: [c.r, c.g, c.b], a: [b.yaw * 3.1 + b.x * 0.7, K.flex * (0.85 + 0.3 * hash(k, 5, 2)), b.depth ?? 1, 0], h: hash(k, 11, 4) });
    });
    bed.forEach((o) => {
      e.set(o.tilt, o.yaw, o.tilt * 0.6, 'YXZ');
      put('bed', { x: o.x, y: o.y, z: o.z, kind: o.kind, m: Float32Array.from(m.compose(p.set(o.x, o.y, o.z), q.setFromEuler(e), s.setScalar(o.s)).elements), c: o.colour });
    });
    heads.forEach((H, k) => {
      c.setRGB(...H.colour);
      put('heads', { x: H.x, y: H.y, z: H.z, branchy: H.branchy ? 1 : 0, m: Float32Array.from(m.compose(p.set(H.x, H.y, H.z), q.setFromAxisAngle(up, H.yaw), s.setScalar(H.s * (H.branchy ? 1.2 : 1))).elements), c: [c.r, c.g, c.b], h: hash(k, 13, 6) });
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
    this.headMeshes = [false, true].map((branchy) => {
      const n = heads.filter((H) => H.branchy === branchy).length;
      if (!n) return null;
      return (branchy ? [this.branchGeo, this.branchLow] : [this.headGeo, this.headLow]).map((g, lvl) => {
        const M = new THREE.InstancedMesh(g, this.coralMat, n);
        M.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3);
        M.count = 0;
        M.name = 'undersea-coral-' + (branchy ? 'branch' : 'head') + (lvl ? '-low' : '');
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
    const n = [0, 0, 0], nb = DM.map(() => 0), nh = [[0, 0], [0, 0]];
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
          const lvl = L.band ? 1 : 0, M = this.headMeshes[it.branchy][lvl], i = nh[it.branchy][lvl]++;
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
      if (![this.headGeo, this.branchGeo, this.headLow, this.branchLow, ...this.bedGeos].includes(M.geometry)) M.geometry.dispose();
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

function mergeList(list) {
  let n = 0;
  for (const g of list) n += g.index ? g.index.count : g.attributes.position.count;
  const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3);
  let o = 0;
  for (const g0 of list) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    pos.set(g.attributes.position.array, o * 3);
    nrm.set(g.attributes.normal.array, o * 3);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  return out;
}
