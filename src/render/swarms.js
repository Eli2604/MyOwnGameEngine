import * as THREE from 'three';
import { patchShader } from './shaderPatch.js';
import { SWARM_SPECIES, stepSwarmChunks, swarmShare } from '../world/gen/terrain/swarmPaint.js';
import { SWARM_THREATS } from '../sim/swarmThreats.js';
import { partFigure, partFigureSettled } from './partFigures.js';

/**
 * The insects and small fish schools painted on a terrain (world.swarms, world/gen/terrain/swarmPaint.js;
 * PLAN3 HM part d, FEAT-208 d), posed in the GPU: one instanced draw a species, every instance's
 * place, heading, wingbeat or tail beat worked out in the vertex shader from the time and its
 * group's and its own phase; the CPU only fills the instances' buffer when a chunk spawns or goes
 * (world/gen/terrain/swarmPaint.js stepSwarmChunks: within `near` of the eye on, past 1.3 × near off) or the
 * weather's share changes. They shrink to nothing as they near `near` (no pop at the edge).
 *
 *  - insects (butterflies, dragonflies, midges, moths): wandering on a Lissajous path round their
 *    group's home, bobbing, their wings beating about the body's long axis (each its own phase);
 *    by the day's weather (sim/insects.js insectWeather: the season, warmth, rain, wind; moths by
 *    night, butterflies and dragonflies by day);
 *  - fish (minnows, sticklebacks, sardines, damselfish): a school circling its home, flat, each
 *    fish's tail swaying in a wave down its body (its beat by its phase), milling slowly in the school.
 *
 * The shapes are a few triangles each, read from their figure file (SWARMS_FIGURE; no bones to key). Tiers (SWARM_TIERS):
 * instances a species at most, and the reach (× a region's near). Cost in this.cost (ms a frame:
 * last, mean, n), counts in this.stats.
 */
export const SWARM_TIERS = {
  ultra: { cap: 6000, reach: 1.25 },
  high: { cap: 4000, reach: 1 },
  medium: { cap: 2000, reach: 0.85 },
  low: { cap: 800, reach: 0.65 },
  lowest: { cap: 300, reach: 0.5 },
};

/* ---------------------------------------------------------------- shapes (unit length along +z) */

/**
 * Their shapes are a file (FEAT-208 d, WP-E): creatures/animals/swarms/figure.glb (render/partFigures.js), a geometry a
 * species, a unit long along +z: an insect a diamond body and a quad a wing a side (the butterfly's and the dragonfly's
 * two pairs; aWing 1 on a wing's vertices), a fish a body flattened sideways (its back the body colour, its belly the
 * light one) and a forked tail; coloured by vertex. Made by scripts/creatureFigures/makeSwarms.mjs from the code that
 * made them here. The scene waits for it (filesReady).
 */
export const SWARMS_FIGURE = 'creatures/animals/swarms';

/** A species' geometry from the figure (its arrays the figure's, shared), or null while the figure is coming. */
function swarmShape(sp) {
  const geos = partFigure(SWARMS_FIGURE)?.geometries;
  // a species with no shape of its own in the figure (the reef's chromis and anthias) borrows another's (its `shape`)
  const G = geos?.[sp] ?? geos?.[SWARM_SPECIES[sp]?.shape];
  if (!G) return null;
  const g = new THREE.BufferGeometry();
  for (const [n, A] of Object.entries(G.attributes)) g.setAttribute(n, new THREE.BufferAttribute(A.array, A.itemSize, A.normalized));
  return g;
}

/* ---------------------------------------------------------------- the shader */

const PARS = /* glsl */ `
attribute vec4 aHome;
attribute vec4 aOff;
attribute vec4 aMove;
attribute float aWing;
uniform float uTime;
uniform vec3 uEye;
uniform vec4 uSp;
uniform float uReach;
// (what scares them, sim/swarmThreats.js: the nearest SWARM_THREATS; xyz its centre, w its reach × its fading strength, 0: none)
uniform vec4 uThreat[${SWARM_THREATS}];
vec3 swPath(float t) {
  float R = max(aMove.x, 0.05);
  float a = t * aMove.y / R + aHome.w;
#ifdef SW_FISH
  return aHome.xyz + vec3(R * cos(a), 0.0, 0.7 * R * sin(a)) * (1.0 + 0.15 * sin(0.37 * a + aHome.w));
#else
  return aHome.xyz + vec3(R * sin(a) * cos(0.31 * a + aHome.w), uSp.z * sin(2.3 * a + aHome.w), R * sin(0.77 * a + 1.7 + aHome.w));
#endif
}
`;
const POSE = /* glsl */ `
  float swT = uTime;
  vec3 swC = swPath(swT);
  vec3 swF = swPath(swT + 0.08) - swC;
  // (a group's members round its home: a school milling slowly, a cloud swirling)
  vec3 swO = aOff.xyz;
#ifdef SW_FISH
  float swA = swT * (0.05 + 0.1 * aOff.w);
#else
  float swA = swT * (0.3 + 0.6 * aOff.w);
#endif
  float swCa = cos(swA), swSa = sin(swA);
  swO.xz = vec2(swCa * swO.x - swSa * swO.z, swSa * swO.x + swCa * swO.z);
  swC += swO;
  // (scattered: pushed out of each threat's sphere, f² of its reach at most, fish mostly sideways; back home as it fades)
  vec3 swPush = vec3(0.0);
  for (int i = 0; i < ${SWARM_THREATS}; i++) {
    vec4 T = uThreat[i];
    if (T.w <= 0.0) continue;
    vec3 d = swC - T.xyz;
#ifdef SW_FISH
    d.y *= 2.0;
#endif
    float L = length(d);
    float f = 1.0 - L / T.w;
    if (f <= 0.0) continue;
    swPush += (L > 1e-3 ? d / L : vec3(1.0, 0.0, 0.0)) * (T.w * f * f * 0.9);
  }
#ifdef SW_FISH
  swPush.y *= 0.25;
#endif
  swC += swPush;
#ifdef SW_FISH
  swF.y *= 0.3;
#endif
  swF = dot(swF, swF) < 1e-10 ? vec3(0.0, 0.0, 1.0) : normalize(swF);
  // (and turned to flee, the more the harder they are pushed)
  vec3 swFl = swF + swPush * 2.0;
  swF = dot(swFl, swFl) < 1e-8 ? swF : normalize(swFl);
  vec3 swR = cross(vec3(0.0, 1.0, 0.0), swF);
  swR = dot(swR, swR) < 1e-8 ? vec3(1.0, 0.0, 0.0) : normalize(swR);
  vec3 swU = cross(swF, swR);
  float swNear = aMove.w * uReach;
  float swFade = 1.0 - smoothstep(swNear * 0.75, swNear, distance(swC, uEye));
  float swS = aMove.z * swFade;
  vec3 swV = position;
  vec3 swNo = normal;
  float swPh = aOff.w * 6.2832;
#ifdef SW_FISH
  // (the tail's wave down the body, stronger towards the tail)
  float swB = clamp((0.2 - swV.z) / 0.7, 0.0, 1.0);
  swV.x += uSp.y * swB * swB * sin(swV.z * 5.0 - 6.2832 * uSp.x * swT * (0.8 + 0.4 * aOff.w) - swPh);
#else
  if (aWing > 0.5) {
    float swAng = uSp.y * sin(6.2832 * uSp.x * swT + swPh);
    float swSide = sign(swV.x), swRr = abs(swV.x);
    swV.x = swSide * swRr * cos(swAng);
    swV.y += swRr * sin(swAng);
  }
#endif
  vec3 swPos = swC + (swR * swV.x + swU * swV.y + swF * swV.z) * swS;
  vec3 objectNormal = swR * swNo.x + swU * swNo.y + swF * swNo.z;
#ifdef USE_TANGENT
  vec3 objectTangent = vec3(tangent.xyz);
#endif
`;

function swarmMaterial(sp, threats) {
  const S = SWARM_SPECIES[sp];
  const fish = S.kind === 'fish';
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, flatShading: true });
  const uniforms = { uTime: { value: 0 }, uEye: { value: new THREE.Vector3() }, uSp: { value: new THREE.Vector4(S.flap, S.amp, S.bob ?? 0, fish ? 1 : 0) }, uReach: { value: 1 }, uThreat: { value: threats } };
  m.userData.uniforms = uniforms;
  patchShader(m, 'swarm', (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = (fish ? '#define SW_FISH\n' : '') + sh.vertexShader.replace('#include <common>', `#include <common>\n${PARS}`).replace('#include <beginnormal_vertex>', POSE).replace('#include <begin_vertex>', 'vec3 transformed = swPos;');
  });
  m.customProgramCacheKey = () => `swarm-${fish ? 'fish' : 'insect'}`;
  return m;
}

/* ---------------------------------------------------------------- the renderer */

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export class SwarmRenderer {
  constructor(parent) {
    this.group = new THREE.Group();
    this.group.name = 'swarms';
    parent.add(this.group);
    this.pools = new Map(); // species → { mesh, geo, buf, cap, n }
    this.on = new WeakMap(); // spawn → Set of chunks on
    this.tier = SWARM_TIERS.medium;
    this.list = null;
    this.lastEye = null;
    this.shares = {};
    // (the threats' uniform, one array every species' material shares: sim/swarmThreats.js packThreats)
    this.threats = new Float32Array(SWARM_THREATS * 4);
    this.cost = { last: 0, mean: 0, n: 0 };
    this.stats = { regions: 0, chunks: 0, instances: 0, draws: 0, refills: 0, spawned: 0, despawned: 0 };
  }
  /** Their figure read, when the world has swarms (main.js sceneReady's files). */
  filesReady(world) {
    return !world?.swarms?.length || (partFigure(SWARMS_FIGURE), partFigureSettled(SWARMS_FIGURE));
  }
  setTier(name) {
    const T = SWARM_TIERS[name] ?? SWARM_TIERS.medium;
    if (T !== this.tier) (this.tier = T), (this.lastEye = null), (this.dirty = true);
  }
  pool(sp) {
    let P = this.pools.get(sp);
    if (P) return P;
    const base = swarmShape(sp);
    if (!base) return null; // (its figure is coming: the next refill)
    const geo = new THREE.InstancedBufferGeometry();
    for (const k of ['position', 'normal', 'color', 'aWing']) geo.setAttribute(k, base.getAttribute(k));
    const mesh = new THREE.Mesh(geo, swarmMaterial(sp, this.threats));
    mesh.name = `swarm-${sp}`;
    mesh.frustumCulled = false; // (each instance is placed in the shader: the mesh's own sphere means nothing)
    mesh.visible = false;
    this.group.add(mesh);
    P = { mesh, geo, buf: null, cap: 0, n: 0 };
    this.grow(P, 256);
    this.pools.set(sp, P);
    return P;
  }
  grow(P, cap) {
    const buf = new THREE.InstancedInterleavedBuffer(new Float32Array(cap * 12), 12);
    buf.setUsage(THREE.DynamicDrawUsage);
    P.geo.setAttribute('aHome', new THREE.InterleavedBufferAttribute(buf, 4, 0));
    P.geo.setAttribute('aOff', new THREE.InterleavedBufferAttribute(buf, 4, 4));
    P.geo.setAttribute('aMove', new THREE.InterleavedBufferAttribute(buf, 4, 8));
    P.buf = buf;
    P.cap = cap;
  }

  /**
   * world: its swarms; time (s); eye [x, y, z] (the world's frame); weather: sim/insects.js
   * insectWeather's (null: all out); threats: the packed uniform (sim/swarmThreats.js ThreatMemory;
   * null: none, they keep to their homes).
   */
  update(world, time, eye, weather = null, threats = null) {
    const t0 = now();
    if (threats) this.threats.set(threats.subarray(0, this.threats.length));
    else this.threats.fill(0);
    const list = world?.swarms ?? null;
    if (list !== this.list) (this.list = list), (this.dirty = true), (this.lastEye = null);
    if (!list?.length) {
      for (const P of this.pools.values()) P.mesh.visible = false;
      this.stats.draws = this.stats.instances = 0;
      return;
    }
    // (the share of each species out now, by the weather: refilled when one moves by 5 %)
    for (const sp of Object.keys(SWARM_SPECIES)) {
      const s = swarmShare(sp, weather);
      if (Math.abs((this.shares[sp] ?? -1) - s) > 0.05 || (s === 0) !== (this.shares[sp] === 0)) (this.shares[sp] = s), (this.dirty = true);
    }
    // (the chunks by the eye: looked at again when it has moved 2 m)
    if (!this.lastEye || Math.hypot(eye[0] - this.lastEye[0], eye[2] - this.lastEye[2]) > 2) {
      this.lastEye = eye.slice();
      for (const sp of list) {
        let on = this.on.get(sp);
        if (!on) this.on.set(sp, (on = new Set()));
        const r = stepSwarmChunks(sp, eye, on, (sp.near ?? 40) * this.tier.reach);
        if (r.changed) (this.dirty = true), (this.stats.spawned += r.spawned), (this.stats.despawned += r.despawned);
      }
    }
    if (this.dirty) this.refill(list);
    for (const P of this.pools.values()) {
      const U = P.mesh.material.userData.uniforms;
      U.uTime.value = time;
      U.uEye.value.set(eye[0], eye[1], eye[2]);
      U.uReach.value = this.tier.reach;
    }
    const ms = now() - t0;
    const c = this.cost;
    c.last = ms;
    c.n++;
    c.mean += (ms - c.mean) / c.n;
  }

  /** The instances of the chunks on, by species, into their buffers (capped by the tier, the share by each one's phase). */
  refill(list) {
    this.dirty = false;
    this.stats.refills++;
    const counts = {};
    let chunks = 0;
    const fill = (sp, A, n) => {
      const share = this.shares[sp] ?? 1;
      // (its own phase as a fixed random: the first `share` of them out, the same ones as the share moves)
      if (!(A[n * 12 + 7] < share)) return;
      const P = this.pool(sp);
      if (!P) return void (this.dirty = true); // (its figure not read yet: filled again next update)
      const k = counts[sp] ?? 0;
      if (k >= this.tier.cap) return;
      if (k >= P.cap) {
        const old = P.buf.array;
        this.grow(P, Math.min(Math.max(P.cap * 2, 256), Math.max(this.tier.cap, 256)));
        P.buf.array.set(old.subarray(0, k * 12));
      }
      P.buf.array.set(A.subarray(n * 12, n * 12 + 12), k * 12);
      counts[sp] = k + 1;
    };
    for (const spn of list) {
      const on = this.on.get(spn);
      if (!on?.size) continue;
      chunks += on.size;
      for (const c of on) for (const [sp, idx] of Object.entries(c.idx)) for (const n of idx) fill(sp, spn.species[sp], n);
    }
    let draws = 0, inst = 0;
    for (const [sp, P] of this.pools) {
      P.n = counts[sp] ?? 0;
      P.geo.instanceCount = P.n;
      P.mesh.visible = P.n > 0;
      if (P.n) {
        P.buf.addUpdateRange(0, P.n * 12);
        P.buf.needsUpdate = true;
        draws++;
        inst += P.n;
      }
    }
    Object.assign(this.stats, { regions: list.length, chunks, instances: inst, draws });
  }

  dispose() {
    for (const P of this.pools.values()) {
      P.geo.dispose();
      P.mesh.material.dispose();
    }
    this.pools.clear();
    this.group.removeFromParent();
  }
}
