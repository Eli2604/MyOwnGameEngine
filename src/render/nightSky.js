import * as THREE from 'three';
import { SKY_CLOUDS_GLSL } from './clouds.js';
import { starCatalogue, bvToRgb, starMatrix, planets, galacticMatrix, limitingMag, meteorRates, pickMeteor, PLANETS } from '../sim/nightSky.js';

/**
 * The night sky as drawn (render/sky.js SkyRenderer owns it; the sky's clock in sim/sky.js, the
 * catalogue, the planets and the meteors' rates in sim/nightSky.js):
 *
 *  - the stars: the Yale Bright Star Catalogue's, one points draw, each a J2000 direction turned to
 *    the scene by one matrix a moment (the precession, the sidereal time, the latitude: they wheel
 *    round the pole over the night); its brightness from its magnitude against the limiting one
 *    (the twilight, the moon, a town, the haze), dimmed by the air low down (0.22 mag an air mass),
 *    twinkling the more the more air it is seen through; its colour by its B−V (spectral type).
 *    The planets (Venus, Mars, Jupiter, Saturn) the first four points, where they stand, steady.
 *  - the meteors: a few streaks at a time (the tier's pool), drawn at random from the rates of the
 *    moment (the sporadic few an hour, the showers' by their radiant's height), each flying away
 *    from its radiant, now and then a fireball.
 *  - the aurora: a few curtains (ribbon meshes, a noise shader: rays, folds drifting along, green
 *    below, red above, a pink fringe in a storm), laid out at 105–320 km up over the arc the
 *    aurora's geometry gives (sim/aurora.js: overhead, or low toward the pole).
 *
 * All of it behind the clouds and the haze as the stars always were (skyClouds; the fog's optical
 * depth by the air mass), and by the quality tier (SKY_TIERS: the stars drawn, the meteors' pool,
 * the curtains and their segments).
 */

/**
 * The night sky's share of the hardware by tier (the laptop's integrated GPU runs medium):
 *   starMag   the faintest catalogue star drawn (draw range: the catalogue is brightest first)
 *   milky     the Milky Way's noise octaves in the dome (0: none)
 *   meteors   streaks at once
 *   aurora    curtains, auroraSeg segments along each
 *   twinkle   the twinkling's strength
 */
export const SKY_TIERS = {
  ultra: { starMag: 6.0, milky: 3, meteors: 10, aurora: 4, auroraSeg: 160, twinkle: 1 },
  high: { starMag: 6.0, milky: 3, meteors: 8, aurora: 3, auroraSeg: 120, twinkle: 1 },
  medium: { starMag: 5.5, milky: 2, meteors: 4, aurora: 2, auroraSeg: 72, twinkle: 1 },
  low: { starMag: 5.0, milky: 1, meteors: 3, aurora: 1, auroraSeg: 48, twinkle: 0.7 },
  lowest: { starMag: 4.5, milky: 0, meteors: 2, aurora: 1, auroraSeg: 32, twinkle: 0.5 },
};
export const skyTierOf = (P) => SKY_TIERS[P?.name] ?? SKY_TIERS.medium;

// (what the clouds let through along d, and the haze's: as the stars always had it)
const THROUGH_GLSL = /* glsl */ `
uniform float uStarFog;
float skyThrough(vec3 d) {
  float through = 1.0;
  if (uCloudCover > 0.0) through = clamp(dot(skyClouds(vec3(1.0), d) - skyClouds(vec3(0.0), d), vec3(0.3333)), 0.0, 1.0);
  return through * exp(-pow(uStarFog / max(d.y, 0.05), 2.0));
}`;

const STAR_VERT = /* glsl */ `
attribute float aMag;
attribute vec3 aCol;
attribute float aTw;
uniform mat3 uEq;
uniform float uLimit, uTime, uTwinkle, uStarSize;
varying vec3 vDir;
varying vec3 vCol;
varying float vA;
void main() {
  vec3 d = uEq * position;
  vDir = d;
  float hdeg = degrees(asin(clamp(d.y, -1.0, 1.0)));
  // the air mass (Kasten & Young), the extinction through it
  float X = 1.0 / (max(d.y, 0.0) + 0.50572 * pow(max(hdeg, 0.0) + 6.07995, -1.6364));
  float m = aMag + 0.22 * (min(X, 40.0) - 1.0);
  // twinkling: the more air the more (a little overhead); the planets hardly
  float s = fract(sin(dot(position, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  float amp = uTwinkle * aTw * clamp(0.06 + (X - 1.0) / 5.0, 0.0, 0.85);
  float tw = 1.0 + amp * (0.5 * sin(uTime * (9.0 + 8.0 * s) + s * 40.0) + 0.3 * sin(uTime * (21.0 + 6.0 * s) + s * 17.0) + 0.2 * sin(uTime * 37.0 + s * 91.0));
  float over = uLimit - m; // magnitudes over the faintest seen
  vA = clamp(over / 1.5, 0.0, 1.0) * max(tw, 0.0) * smoothstep(-0.02, 0.03, d.y);
  // the bright ones larger and brighter than white (the bloom catches the brightest)
  vCol = aCol * (0.7 + 0.28 * clamp(2.0 - m, 0.0, 6.5)) * max(tw, 0.2);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(d, 1.0);
  gl_PointSize = vA > 0.0 ? uStarSize * (1.0 + 0.3 * clamp(1.5 - m, 0.0, 6.0)) : 0.0;
}`;
const STAR_FRAG = /* glsl */ `
uniform float uStarOpacity;
varying vec3 vDir;
varying vec3 vCol;
varying float vA;
${SKY_CLOUDS_GLSL}
${THROUGH_GLSL}
void main() {
  float r = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.1, r);
  float o = uStarOpacity * vA * a;
  if (o < 0.004) discard;
  o *= skyThrough(normalize(vDir));
  if (o < 0.004) discard;
  gl_FragColor = vec4(vCol, o);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const METEOR_VERT = /* glsl */ `
attribute vec3 aInfo; // along (0 tail .. 1 head), side (-1 .. 1), brightness
attribute vec3 aCol;
varying vec3 vDir;
varying vec3 vInfo;
varying vec3 vCol;
void main() {
  vDir = position;
  vInfo = aInfo;
  vCol = aCol;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const METEOR_FRAG = /* glsl */ `
varying vec3 vDir;
varying vec3 vInfo;
varying vec3 vCol;
${SKY_CLOUDS_GLSL}
${THROUGH_GLSL}
void main() {
  float along = vInfo.x, side = abs(vInfo.y);
  // a thin streak fading to its tail, a bright head
  float core = exp(-side * side * 9.0);
  float a = core * along * along * (0.55 + 0.45 * smoothstep(0.85, 1.0, along)) * vInfo.z;
  if (a < 0.003) discard;
  a *= skyThrough(normalize(vDir));
  vec3 c = mix(vCol, vec3(1.0, 0.98, 0.92), smoothstep(0.8, 1.0, along) * 0.6);
  gl_FragColor = vec4(c * a, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const AURORA_VERT = /* glsl */ `
attribute vec2 aUV; // along -1..1, up 0..1
uniform float uAz, uDist, uOff, uPhase, uTime, uBase, uTop, uLen;
varying vec3 vDir;
varying vec2 vUV;
varying float vFold;
void main() {
  vUV = aUV;
  float u = aUV.x;
  // the curtain's folds, drifting along it (km)
  float t = uTime;
  float fold = 70.0 * sin(u * 4.0 + t * 0.05 + uPhase) + 28.0 * sin(u * 11.0 - t * 0.11 + uPhase * 2.3) + 9.0 * sin(u * 29.0 + t * 0.37 + uPhase * 0.7);
  vFold = fold;
  vec3 f = vec3(sin(uAz), 0.0, -cos(uAz));
  vec3 r = vec3(cos(uAz), 0.0, sin(uAz));
  vec3 P = f * (uDist + uOff + fold) + r * (u * uLen);
  float h = mix(uBase, uTop, aUV.y);
  // over the Earth's curve (km; R 6371)
  float y = h - dot(P.xz, P.xz) / 12742.0;
  vec3 d = normalize(vec3(P.x, y, P.z));
  vDir = d;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(d, 1.0);
}`;
const AURORA_FRAG = /* glsl */ `
uniform float uTime, uPhase, uStrength, uRed, uK;
varying vec3 vDir;
varying vec2 vUV;
varying float vFold;
${SKY_CLOUDS_GLSL}
${THROUGH_GLSL}
float h1(float x) { return fract(sin(x * 127.1) * 43758.5453); }
float n1(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(h1(i), h1(i + 1.0), f); }
void main() {
  float u = vUV.x, v = vUV.y;
  float t = uTime;
  // its rays: fine upright streaks moving along, brighter bundles
  // (softened: two scales of streak blended, less contrast, so they read as rays, not hard straight bars)
  float fine = 0.6 * n1(u * 140.0 + t * 0.6 + uPhase * 9.0) + 0.4 * n1(u * 61.0 + t * 0.4 + uPhase * 4.0);
  float rays = 0.6 + 0.4 * fine * (0.55 + 0.45 * n1(u * 37.0 - t * 0.25 + uPhase));
  float pulse = 0.55 + 0.45 * n1(u * 6.0 + t * 0.18 + uPhase * 3.0);
  // the lower edge: brightest just above it, soft below (it fades out over a few percent of its
  // height, wavering along the curtain: a crisp line under the green read as a cut edge)
  float vb = v - 0.06 * n1(u * 23.0 + t * 0.3 + uPhase * 5.0);
  float base = smoothstep(0.0, 0.16, vb);
  base *= base;
  float green = base * exp(-max(0.0, v - 0.1) * 3.2);
  float red = smoothstep(0.25, 0.75, v) * exp(-(v - 0.7) * (v - 0.7) * 5.0) * (0.35 + uRed);
  float fringe = smoothstep(0.24, 0.1, vb) * base * max(0.0, uStrength - 0.65) * 2.5;
  float ends = smoothstep(1.0, 0.7, abs(u)) * smoothstep(1.0, 0.72, v);
  vec3 c = (vec3(0.12, 1.0, 0.38) * green + vec3(0.85, 0.12, 0.28) * red * 0.6 + vec3(0.9, 0.3, 0.7) * fringe) * rays * pulse * ends;
  float k = uStrength * uK * skyThrough(normalize(vDir)) * smoothstep(-0.01, 0.03, vDir.y);
  c *= k;
  if (max(c.r, max(c.g, c.b)) < 0.001) discard;
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const tmpV = new THREE.Vector3();
/** v turned by the angle a (rad) about the unit axis k (Rodrigues), into out. */
function rotate(v, k, a, out) {
  const c = Math.cos(a), s = Math.sin(a), d = v.dot(k);
  tmpV.crossVectors(k, v);
  return out.copy(v).multiplyScalar(c).addScaledVector(tmpV, s).addScaledVector(k, d * (1 - c));
}

export class NightSky {
  /**
   * group: the sky's (round the camera, scaled to its radius); uniforms: the clouds' and the sky's
   * (the dome's: the stars' and the rest's cloud lookups share them); hook: the clouds' picture's
   * size for each draw (SkyRenderer.cloudHook).
   */
  constructor(group, uniforms, hook) {
    this.tier = SKY_TIERS.medium;
    this.shared = { uStarFog: { value: 0 } };
    const C = starCatalogue();
    this.cat = C;
    const NP = PLANETS.length;
    const n = NP + C.n;
    const pos = new Float32Array(n * 3), mag = new Float32Array(n), col = new Float32Array(n * 3), tw = new Float32Array(n);
    pos.set(C.eq, NP * 3);
    mag.set(C.mag, NP);
    for (let i = 0; i < C.n; i++) {
      col.set(bvToRgb(C.bv[i]), (NP + i) * 3);
      tw[NP + i] = 1;
    }
    for (let i = 0; i < NP; i++) {
      pos.set([0, 0, -1], i * 3);
      mag[i] = 99;
      tw[i] = 0.12;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aMag', new THREE.BufferAttribute(mag, 1));
    g.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aTw', new THREE.BufferAttribute(tw, 1));
    this.starU = { uEq: { value: new THREE.Matrix3() }, uLimit: { value: 6 }, uTime: { value: 0 }, uTwinkle: { value: 1 }, uStarSize: { value: 1.7 }, uStarOpacity: { value: 1 } };
    this.stars = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { ...uniforms, ...this.shared, ...this.starU }, vertexShader: STAR_VERT, fragmentShader: STAR_FRAG, transparent: true, depthWrite: false, fog: false }));
    this.stars.onBeforeRender = hook;
    this.stars.renderOrder = -2;
    this.stars.frustumCulled = false;
    group.add(this.stars);
    this.counts = {};
    for (const [k, T] of Object.entries(SKY_TIERS)) {
      let c = 0;
      while (c < C.n && C.mag[c] <= T.starMag) c++;
      this.counts[k] = NP + c;
    }
    this.stars.geometry.setDrawRange(0, this.counts.medium);
    this.planetT = null;
    this.planetInfo = [];

    // the meteors: a pool of streaks, one mesh (4 vertices each), written each frame
    this.meteorMax = 10;
    const mg = new THREE.BufferGeometry();
    const mv = this.meteorMax * 4;
    mg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(mv * 3), 3).setUsage(THREE.DynamicDrawUsage));
    mg.setAttribute('aInfo', new THREE.BufferAttribute(new Float32Array(mv * 3), 3).setUsage(THREE.DynamicDrawUsage));
    mg.setAttribute('aCol', new THREE.BufferAttribute(new Float32Array(mv * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const idx = [];
    for (let k = 0; k < this.meteorMax; k++) idx.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4 + 2, k * 4 + 1, k * 4 + 3);
    mg.setIndex(idx);
    this.meteorMesh = new THREE.Mesh(mg, new THREE.ShaderMaterial({ uniforms: { ...uniforms, ...this.shared }, vertexShader: METEOR_VERT, fragmentShader: METEOR_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide }));
    this.meteorMesh.onBeforeRender = hook;
    this.meteorMesh.renderOrder = -2;
    this.meteorMesh.frustumCulled = false;
    this.meteorMesh.visible = false;
    this.meteorMesh.userData.noAO = true;
    group.add(this.meteorMesh);
    this.meteors = [];
    this.rates = null;
    this.rnd = Math.random;

    // the aurora: curtains (made for the tier: configure)
    this.auroraU = { uAz: { value: 0 }, uDist: { value: 0 }, uTime: { value: 0 }, uBase: { value: 105 }, uTop: { value: 320 }, uLen: { value: 1400 }, uStrength: { value: 0 }, uRed: { value: 0.3 }, uK: { value: 0.42 } };
    this.auroraGroup = new THREE.Group();
    this.auroraGroup.visible = false;
    group.add(this.auroraGroup);
    this.uniforms = uniforms;
    this.hook = hook;
    this.curtains = [];
    this.buildAurora();
  }

  /** The quality's preset (render/quality.js): the stars drawn, the meteors' pool, the curtains. */
  configure(P) {
    const T = skyTierOf(P);
    const changed = T !== this.tier;
    this.tier = T;
    this.stars.geometry.setDrawRange(0, this.counts[P?.name] ?? this.counts.medium);
    this.starU.uTwinkle.value = T.twinkle;
    if (changed) this.buildAurora();
  }

  buildAurora() {
    for (const c of this.curtains) {
      c.geometry.dispose();
      c.material.dispose();
      this.auroraGroup.remove(c);
    }
    this.curtains = [];
    const T = this.tier;
    const seg = T.auroraSeg;
    const uv = new Float32Array((seg + 1) * 2 * 2);
    const pos = new Float32Array((seg + 1) * 2 * 3);
    const idx = [];
    for (let i = 0; i <= seg; i++) {
      const u = (i / seg) * 2 - 1;
      uv.set([u, 0, u, 1], i * 4);
      if (i < seg) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    }
    for (let k = 0; k < T.aurora; k++) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); // (placed in the shader)
      g.setAttribute('aUV', new THREE.BufferAttribute(uv, 2));
      g.setIndex(idx);
      const U = { ...this.uniforms, ...this.shared, ...this.auroraU, uOff: { value: (k - (T.aurora - 1) / 2) * 140 + (k % 2) * 40 }, uPhase: { value: k * 2.17 + 0.4 } };
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: U, vertexShader: AURORA_VERT, fragmentShader: AURORA_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
      m.onBeforeRender = this.hook;
      m.frustumCulled = false;
      m.renderOrder = -2;
      m.userData.noAO = true;
      this.auroraGroup.add(m);
      this.curtains.push(m);
    }
  }

  /**
   * The sky state of the moment (sim/sky.js skyState) and what dims the stars: the weather's grey,
   * the cloud cover, a town's glow. Turns the stars, places the planets, sets the limiting
   * magnitude, the meteors' rates and the aurora. Returns the limiting magnitude.
   */
  set(S, { grey = 0, cover = 0, city = 0, W = null } = {}) {
    const M = starMatrix(S);
    this.matrix = M;
    this.starU.uEq.value.set(...M);
    this.galactic = galacticMatrix(M);
    // the planets (they move slowly: again when the clock has moved an hour)
    if (this.planetT == null || Math.abs(S.T - this.planetT) > 1.1e-6) {
      this.planetT = S.T;
      this.planetInfo = planets(S.T);
      const g = this.stars.geometry;
      const pos = g.attributes.position, mag = g.attributes.aMag, col = g.attributes.aCol;
      this.planetInfo.forEach((p, i) => {
        pos.setXYZ(i, ...p.eq);
        mag.setX(i, p.mag);
        col.setXYZ(i, ...p.rgb);
      });
      pos.needsUpdate = mag.needsUpdate = col.needsUpdate = true;
    }
    const moonUp = Math.max(0, Math.min(1, S.moon.dir[1] * 4));
    const lm = limitingMag({ el: S.skyEl ?? S.sun.elevation, moonLight: (S.moon.light ?? S.moon.illumination) * moonUp, city, grey });
    this.limit = lm;
    this.starU.uLimit.value = lm;
    this.stars.visible = lm > -3 && !this.under;
    // the meteors to come (per hour), when it is dark enough to see them
    this.rates = lm > 2 && W ? meteorRates(S, { lm, cover, W }) : null;
    this.clockRate = W?.clock === 'running' ? Math.max(1, W.timeSpeed ?? 60) : 1;
    // the aurora
    const A = S.aurora;
    const k = A ? A.strength * (1 - 0.8 * Math.max(0, Math.min(1, grey))) : 0;
    this.auroraGroup.visible = k > 0.01 && this.tier.aurora > 0;
    if (this.auroraGroup.visible) {
      const U = this.auroraU;
      U.uAz.value = (A.azimuth * Math.PI) / 180;
      U.uDist.value = A.distance;
      U.uStrength.value = k;
      U.uRed.value = A.red;
      U.uTop.value = 320 + 8 * (A.kp ?? 2);
      // (spread across the sky when overhead, close behind one another low over the horizon)
      const n = this.curtains.length, gap = A.overhead > 0 ? 320 : 140;
      this.curtains.forEach((c, i) => (c.material.uniforms.uOff.value = (i - (n - 1) / 2) * gap + (i % 2) * 40));
    }
    return lm;
  }

  /** The haze's optical depth in front of the stars, the meteors and the aurora (render/sky.js starFogOf). */
  setFog(depth) {
    this.shared.uStarFog.value = depth;
  }

  /**
   * A meteor now (for the moment's rates, or a sporadic one): fireball forces one. Returns it.
   * opts.at: a scene direction to start from.
   */
  spawnMeteor({ fireball = false, at = null, time = this.time ?? 0 } = {}) {
    const rnd = this.rnd;
    const m = this.rates ? pickMeteor(this.rates, rnd) : pickMeteor({ total: 1, showers: [], sporadic: 1 }, rnd);
    if (fireball && !m.fireball) {
      m.fireball = true;
      m.mag = -3 - rnd() * 4;
    }
    // where it starts: high enough to see, 15–70° from its radiant
    const s = new THREE.Vector3();
    const R = m.radiant ? new THREE.Vector3(...m.radiant) : null;
    for (let k = 0; k < 20; k++) {
      if (at) s.fromArray(at).normalize();
      else {
        const az = rnd() * Math.PI * 2, el = Math.asin(0.26 + rnd() * 0.66);
        s.set(Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az));
      }
      if (!R || at) break;
      const ang = Math.acos(Math.max(-1, Math.min(1, s.dot(R))));
      if (ang > 0.26 && ang < 1.2) break;
    }
    // which way: away from the radiant (a sporadic one any way, a little downward more often)
    const dir = new THREE.Vector3();
    let fromRad = 1;
    if (R) {
      dir.copy(s).multiplyScalar(s.dot(R)).sub(R);
      fromRad = Math.sin(Math.acos(Math.max(-1, Math.min(1, s.dot(R)))));
    } else {
      const up = new THREE.Vector3(0, 1, 0);
      const e = new THREE.Vector3().crossVectors(up, s).normalize();
      const n = new THREE.Vector3().crossVectors(s, e);
      const a = rnd() * Math.PI * 2;
      dir.copy(e).multiplyScalar(Math.cos(a)).addScaledVector(n, Math.sin(a) - 0.4);
    }
    dir.addScaledVector(s, -dir.dot(s)).normalize();
    const axis = new THREE.Vector3().crossVectors(s, dir).normalize();
    const speed = ((10 + m.v * 0.35) * (0.35 + 0.65 * fromRad) * Math.PI) / 180; // rad/s on the sky
    const dur = m.fireball ? 2 + rnd() * 2.5 : 0.25 + rnd() * 0.7;
    const b = Math.min(m.fireball ? 6 : 2.2, 10 ** (-0.4 * (m.mag - 1.5)));
    const fast = Math.max(0, Math.min(1, (m.v - 35) / 30));
    const col = m.fireball ? [0.55, 1, 0.6] : [1 - 0.25 * fast, 0.88 + 0.1 * fast, 0.7 + 0.2 * fast];
    const met = { s, axis, speed, dur, t0: time, b, col, w: m.fireball ? 0.006 : 0.0022, tail: m.fireball ? 0.35 : 0.12, ...m };
    if (this.meteors.length >= Math.min(this.meteorMax, this.tier.meteors)) this.meteors.shift();
    this.meteors.push(met);
    return met;
  }

  /** Each frame: time (s, the view's), dt (s), the camera for the twinkle's clock. */
  update(time, dt) {
    this.time = time;
    this.starU.uTime.value = time;
    this.auroraU.uTime.value = time;
    // meteors at random from the rates (per hour of the sky's clock)
    if (this.rates && dt > 0 && this.stars.visible) {
      const perS = (this.rates.total / 3600) * this.clockRate;
      let n = 0;
      if (this.rnd() < 1 - Math.exp(-perS * Math.min(dt, 0.25))) n++;
      for (let k = 0; k < n; k++) this.spawnMeteor({ time });
    }
    this.meteors = this.meteors.filter((m) => time - m.t0 < m.dur);
    this.writeMeteors(time);
  }

  writeMeteors(time) {
    const mesh = this.meteorMesh;
    mesh.visible = this.meteors.length > 0;
    if (!mesh.visible) return;
    const g = mesh.geometry;
    const P = g.attributes.position.array, I = g.attributes.aInfo.array, Cc = g.attributes.aCol.array;
    P.fill(0);
    I.fill(0);
    const head = (this._h ??= new THREE.Vector3()), tail = (this._t ??= new THREE.Vector3()), side = (this._s ??= new THREE.Vector3());
    this.meteors.forEach((m, k) => {
      const age = time - m.t0;
      const f = age / m.dur;
      rotate(m.s, m.axis, m.speed * age, head);
      // the trail grows to its length, then follows; the light rises and fades (a fireball flares)
      const len = Math.min(m.tail, m.speed * age);
      rotate(head, m.axis, -len, tail);
      const flare = m.fireball ? 1 + 1.5 * Math.exp(-(((f - 0.7) / 0.08) ** 2)) : 1;
      const b = m.b * Math.sin(Math.PI * Math.min(1, f * 1.1)) ** 0.6 * flare;
      side.copy(m.axis).multiplyScalar(m.w);
      const o = k * 4;
      const set = (i, p, sgn, along) => {
        P[(o + i) * 3] = (p.x + side.x * sgn) * 0.96;
        P[(o + i) * 3 + 1] = (p.y + side.y * sgn) * 0.96;
        P[(o + i) * 3 + 2] = (p.z + side.z * sgn) * 0.96;
        I[(o + i) * 3] = along;
        I[(o + i) * 3 + 1] = sgn;
        I[(o + i) * 3 + 2] = b;
        Cc.set(m.col, (o + i) * 3);
      };
      set(0, tail, -1, 0);
      set(1, tail, 1, 0);
      set(2, head, -1, 1);
      set(3, head, 1, 1);
    });
    g.attributes.position.needsUpdate = g.attributes.aInfo.needsUpdate = g.attributes.aCol.needsUpdate = true;
  }
}
