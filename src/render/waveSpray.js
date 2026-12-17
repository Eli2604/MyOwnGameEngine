import { LIVE } from './quality.js';
import * as THREE from 'three';
import { SprayCloud, KIND, SPRAY } from '../sim/waveSpray.js';
import { windAt } from '../sim/wind.js';
import { waveHeight } from '../sim/buoyancy.js';
import { HULL } from '../sim/hullSpray.js';
import { cullDynamic } from './culling.js';

/**
 * The spray the waves throw off what stands in the sea (sim/waveSpray.js), drawn as a living
 * volume: soft billboards whose density is a domain-warped noise that churns over their life, so
 * the cloud billows, rises, spreads and fades as flames do through the air, but white water and
 * mist.
 *
 *  - The parcels are the simulation's (SprayCloud: drag, gravity, the wind, curl-noise eddies,
 *    evaporation), stepped here each frame near the camera only (a pool of 6000); an impact further
 *    off throws a few big billows instead (the level of detail), and beyond ~900 m nothing.
 *  - Colour by optical thickness: the drops' total cross-section over the parcel's area,
 *    τ = N π r² / (π σ²) (N drops of radius r spread over σ): opaque white where it is thick, a
 *    grey-blue veil where it thins, a haze as the mist dries down to its salt.
 *  - Lit by the sun with forward scattering (Henyey–Greenstein, g ≈ 0.75 for drops: their
 *    diffraction peak): a bright rim on the spray against the sun, flat grey with it behind you.
 *  - Rainbows in the mist: with the sun behind the camera, the fine drops at 40.6–42.3° from the
 *    antisolar point light up in the spectrum (red outside), the mist's own share of it.
 *  - The sea: white water spreading round each impact's base and where the drops fall back (the
 *    ocean's foam: render/ocean.js setSprayFoam); the sheet washing down the face (drops that hit
 *    it turn to SHEET parcels sliding down, drawn as foam streaks).
 *  - On you: in the spray the screen gets drops on it (a few blurred beads, running down).
 */
const MAX = 6000;
// (m: impacts within LIVE.sprayNear get all their parcels: 160 on the laptop, render/quality.js)
const FOAM = 24;

const VERT = /* glsl */ `
attribute float aSize;
attribute float aAlpha;
attribute float aSeed;
attribute float aKind;
attribute float aAge;
uniform float uScale;
varying float vAlpha;
varying float vSeed;
varying float vKind;
varying float vAge;
varying vec3 vDir;
void main() {
  vAlpha = aAlpha;
  vSeed = aSeed;
  vKind = aKind;
  vAge = aAge;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vDir = normalize(wp.xyz - cameraPosition);
  vec4 mv = viewMatrix * wp;
  gl_PointSize = aAlpha <= 0.002 ? 0.0 : clamp(aSize * uScale / -mv.z, 1.5, 1400.0);
  gl_Position = projectionMatrix * mv;
}
`;
const FRAG = /* glsl */ `
uniform vec3 uSun;
uniform vec3 uSunCol;
uniform vec3 uAmb;
uniform float uTime;
uniform float uBow;
varying float vAlpha;
varying float vSeed;
varying float vKind;
varying float vAge;
varying vec3 vDir;
// (a hash without sin: sin of a large argument loses its digits on a GPU, the noise in squares far out: PLAN3 DU)
float h21(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vn(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float a = 0.5, s = 0.0;
  for (int k = 0; k < 4; k++) {
    s += a * vn(p);
    p = p * 2.03 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return s;
}
// the spectrum of a rainbow by the angle from the antisolar point (deg): violet 40.6 … red 42.3
vec3 bow(float ang) {
  float x = (ang - 40.6) / 1.7;
  if (x < -0.15 || x > 1.15) return vec3(0.0);
  vec3 c = clamp(vec3(abs(x * 6.0 - 4.5) - 1.5, 2.0 - abs(x * 6.0 - 3.0), 2.0 - abs(x * 6.0 - 1.0)), 0.0, 1.0);
  return c * smoothstep(-0.15, 0.05, x) * (1.0 - smoothstep(0.95, 1.15, x));
}
void main() {
  vec2 pc = gl_PointCoord - 0.5;
  float r = length(pc) * 2.0;
  if (r > 1.0) discard;
  float dens;
  if (vKind < 0.5) {
    // drops: a cluster of beads, dense at its heart
    float g = vn(pc * 9.0 + vSeed * 31.0);
    dens = (1.0 - smoothstep(0.2, 1.0, r)) * (0.45 + 0.8 * g);
  } else if (vKind > 1.5 && vKind < 2.5) {
    // the sheet washing down the face: foam, lacy
    float g = fbm(pc * vec2(4.0, 9.0) + vec2(vSeed * 13.0, uTime * 0.7));
    dens = (1.0 - smoothstep(0.3, 1.0, r)) * smoothstep(0.35, 0.65, g);
  } else {
    // mist, the jet, a far billow: a churning puff (domain-warped noise, its shape turning over its
    // life), its edge eaten away by the noise so no two are round
    vec2 q = pc * 2.2 + vSeed * 17.0;
    float t = uTime * 0.3 + vAge * 0.5;
    vec2 warp = vec2(fbm(q + vec2(t, -t)), fbm(q + vec2(5.2 - t, 1.3 + t * 0.7)));
    float g = fbm(q + 2.2 * warp + vec2(0.0, -vAge * 0.7));
    float core = pow(max(0.0, 1.0 - r * r), 1.5);
    dens = core * smoothstep(0.32, 0.8, g + 0.45 * core - 0.1);
  }
  float a = clamp(vAlpha * dens * (vKind < 0.5 ? 1.0 : 0.75), 0.0, 1.0);
  if (a < 0.004) discard;
  // thick: white; thin: grey-blue
  vec3 base = mix(vec3(0.74, 0.8, 0.86), vec3(0.98, 0.99, 1.0), clamp(dens * 1.3 * min(1.0, vAlpha * 1.5), 0.0, 1.0));
  // the sun: forward scattering (Henyey–Greenstein), brightest at the thin edges against it
  float mu = dot(vDir, uSun);
  float g = 0.75;
  float hg = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * mu, 1.5) / (4.0 * 3.14159);
  float rim = (0.35 + 0.65 * (1.0 - dens)) * hg;
  // (the sky's light all round, the sun's through it: white spray stays white in a grey storm)
  vec3 col = base * (uAmb + uSunCol * (0.45 + 0.3 * max(uSun.y, 0.0))) + uSunCol * rim * 0.9;
  // the rainbow in the mist (the sun behind the camera)
  if (vKind > 0.5 && vKind < 1.5 && uBow > 0.0) {
    float ang = degrees(acos(clamp(dot(vDir, -uSun), -1.0, 1.0)));
    col += bow(ang) * uBow * 0.55 * uSunCol;
  }
  gl_FragColor = vec4(col, a);
}
`;

/** How far the spray's ambient light is taken toward a grey of the same luminance (0 none, 1 grey). */
export const SPRAY_AMB_GREY = 0.8;
/** c (a Color) taken k of the way toward the grey of its own luminance, in place. */
export function greyed(c, k) {
  const l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  c.r += (l - c.r) * k;
  c.g += (l - c.g) * k;
  c.b += (l - c.b) * k;
  return c;
}

export class WaveSprayRenderer {
  constructor(root) {
    this.root = root;
    this.cloud = new SprayCloud(MAX);
    const geo = new THREE.BufferGeometry();
    const mk = (n) => new THREE.BufferAttribute(new Float32Array(MAX * n), n).setUsage(THREE.DynamicDrawUsage);
    this.aPos = mk(3);
    this.aSize = mk(1);
    this.aAlpha = mk(1);
    this.aSeed = mk(1);
    this.aKind = mk(1);
    this.aAge = mk(1);
    geo.setAttribute('position', this.aPos);
    geo.setAttribute('aSize', this.aSize);
    geo.setAttribute('aAlpha', this.aAlpha);
    geo.setAttribute('aSeed', this.aSeed);
    geo.setAttribute('aKind', this.aKind);
    geo.setAttribute('aAge', this.aAge);
    geo.setDrawRange(0, 0);
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        uScale: { value: 800 },
        uSun: { value: new THREE.Vector3(0.3, 0.8, 0.2).normalize() },
        uSunCol: { value: new THREE.Color(1, 0.97, 0.9) },
        uAmb: { value: new THREE.Color(0.5, 0.55, 0.6) },
        uTime: { value: 0 },
        uBow: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
    });
    this.points = new THREE.Points(geo, this.material);
    cullDynamic(this.points, { pad: 10 }); // (the sphere round the spray alive; a breaker's sheets are metres across)
    // (its program compiled with the scene's, not at the first spray after the scene said ready: drawn empty once,
    // not culled, the first frame it is in the scene; then culled by its sphere again)
    if (this.points.frustumCulled) {
      this.points.frustumCulled = false;
      this.points.onBeforeRender = () => {
        this.points.frustumCulled = true;
        this.points.onBeforeRender = THREE.Object3D.prototype.onBeforeRender;
      };
    }
    this.points.renderOrder = 4;
    root.add(this.points);
    this.lastId = 0;
    this.foam = []; // white water on the sea: { x, z, t0, r0, grow, s, dur }
    this.wet = 0;
    this.time = 0;
    this.stats = { parcels: 0, ms: 0, impacts: 0 };
    this._w = [0, 0, 0];
    this._air = {};
    this._F = {};
  }

  setWorld(world, ocean) {
    this.world = world;
    this.ocean = ocean;
    this.cloud.clear();
    this.foam.length = 0;
    this.lastId = world?.waveImpactId ?? 0;
    this.points.visible = !!world?.sea || !!world?.floats?.length;
  }

  /**
   * One frame: dt (s), cam [x, y, z] (the world's frame), weather, the sun ({ dir: Vector3, color,
   * intensity }), the ambient light (Color), scale (the points' size per metre at 1 m: View.pointScale).
   */
  update(dt, { cam, weather, sun, amb, scale, lens = false }) {
    this.lensOn = lens;
    const w = this.world;
    const C = this.cloud;
    // (the sea's waves, or boats on a lake or a river: their own spray, sim/hullSpray.js)
    if (!(w?.sea || w?.floats?.length) || w.vacuum || !cam) {
      this.points.geometry.setDrawRange(0, 0);
      this.setFoam([]);
      return;
    }
    const t0 = performance.now();
    dt = Math.min(dt, 0.05);
    this.time += dt;
    const U = this.material.uniforms;
    U.uTime.value = this.time;
    U.uScale.value = scale;
    if (sun?.dir) U.uSun.value.copy(sun.dir).normalize();
    if (sun?.color) U.uSunCol.value.copy(sun.color).multiplyScalar(Math.min(1.3, (sun.intensity ?? 2) / 2.2));
    // (the sky's light, greyed: at night the hemisphere's sky colour is a deep blue, and spray lit by
    // nothing else (no environment map on it) showed as a saturated blue cloud round the ships)
    if (amb) greyed(U.uAmb.value.copy(amb), SPRAY_AMB_GREY);
    // a rainbow: the sun up but low (under ~42°, else the bow is below the horizon), behind you
    const sd = U.uSun.value;
    U.uBow.value = sd.y > 0.02 && sd.y < 0.67 ? Math.min(1, (sun?.intensity ?? 2) / 2) * (1 - (weather?.sunshine != null ? 1 - weather.sunshine : 0)) : 0;
    // (no sea: the level of the water the boats are on, from their last events)
    const level = w.sea ? w.sea.level : this.pondY ?? 0;
    this.level = level;
    const spec = w.sea ? w.waveSpec : null;
    const wt = w.waveTime ? w.waveTime() : w.time ?? 0;
    const A10 = windAt({ weather }, 0, 10, 0, (this._mean ??= {}), { sea: true });
    const mean = [A10.vx, 0, A10.vz];
    // the new impacts: near ones throw all their spray, further ones less, far ones a few billows
    let n = 0;
    for (const I of w.waveImpacts ?? []) {
      if (I.id <= this.lastId) continue;
      n++;
      const d = Math.hypot(I.p[0] - cam[0], I.p[1] - cam[1], I.p[2] - cam[2]);
      if (d > SPRAY.far) continue;
      if (I.kind) {
        this.boatEvent(I, d, mean);
        continue;
      }
      if (I.spray > 0 && I.vUp > SPRAY.minJet) {
        if (d < LIVE.sprayNear) C.emit(I, { lod: d < 60 ? 1 : 1 - 0.7 * ((d - 60) / (LIVE.sprayNear - 60)), wind: [mean[0], mean[2]] });
        else C.emit(I, { far: true, wind: [mean[0], mean[2]] });
      }
      // white water round its base, spreading (by how hard it struck)
      if (I.vUp > 2) this.foam.push({ x: I.p[0] + I.n[0] * 0.8, z: I.p[2] + I.n[1] * 0.8, t0: this.time, r0: 0.6 * I.width + 0.5, grow: 0.6 + 0.08 * I.runup, s: Math.min(1, 0.25 + I.vUp / 20), dur: 5 + Math.min(6, I.runup * 0.4) });
    }
    if (w.waveImpacts?.length) this.lastId = Math.max(this.lastId, w.waveImpacts[w.waveImpacts.length - 1].id);
    this.stats.impacts = n;
    // the spray's air: the air simulation's where it reaches, else the weather's over the sea
    const air = this._air;
    const WS = (this._windSim ??= {});
    WS.world = w.vx && w.anx > 0 ? w : null;
    const env = (this.env ??= {
      wind: (x, y, z, o) => {
        // (sim/wind.js: the air's where it reaches, else the weather's over the sea at that height)
        WS.weather = this.weatherNow;
        windAt(WS, x, y, z, air, { sea: true, above: y - this.level });
        o[0] = air.vx;
        o[1] = air.vy;
        o[2] = air.vz;
        return o;
      },
      seaY: (x, z) => {
        if (!this.spec) return this.level;
        return this.level + waveHeight(this.spec, x, z, this.wt);
      },
      solid: (x, y, z) => {
        const W = this.world;
        const i = W.voxelAt(x, y, z);
        return i >= 0 && W.mat[i] !== 0;
      },
    });
    this.weatherNow = weather;
    this.spec = spec;
    this.wt = wt;
    env.T = weather?.ambient ?? 15;
    env.rh = Math.max(0.6, weather?.humidity ?? 0.85);
    env.t = this.time;
    env.seaTop = level + (spec ? 1.6 * spec.Hs + 0.3 : 0.5);
    env.drift = [mean[0], mean[2]];
    env.turb = 0.25 + 0.08 * Math.hypot(mean[0], mean[2]);
    C.step(dt, env);
    // where the drops fell back: foam (merged into a few spots a frame)
    const S = C.splashes;
    if (S.length) {
      let sx = 0, sz = 0, m = 0;
      for (let k = 0; k < S.length; k += 3) {
        sx += S[k] * S[k + 2];
        sz += S[k + 1] * S[k + 2];
        m += S[k + 2];
      }
      if (m > 20 && Math.random() < 0.35) this.foam.push({ x: sx / m, z: sz / m, t0: this.time, r0: 1 + Math.min(4, Math.sqrt(m) * 0.05), grow: 0.4, s: Math.min(0.8, 0.2 + m / 3000), dur: 4 });
    }
    // the foam patches: the strongest live ones to the ocean
    this.foam = this.foam.filter((f) => this.time - f.t0 < f.dur);
    if (this.foam.length > 64) this.foam.splice(0, this.foam.length - 64);
    this.setFoam(this.foam);
    void level;
    this.fill(cam);
    this.stats.parcels = C.n;
    this.stats.ms = performance.now() - t0;
  }

  /**
   * A boat's event (sim/hullSpray.js): a crest on its side, its bow's sheet, a slam, a splash (an
   * oar, a paddle, a man), its wake. Their parcels only while the pool is under the boats' share
   * (HULL.share), none for a boat worked out coarsely (far off: only its white water).
   */
  boatEvent(I, d, mean) {
    const C = this.cloud;
    const budget = Math.round(C.max * HULL.share);
    const lod = d < 60 ? 1 : Math.max(0.2, 1 - 0.8 * ((d - 60) / (LIVE.sprayNear - 60)));
    if (!this.world.sea && I.p) this.pondY = I.kind === 'splash' || I.kind === 'wake' || I.kind === 'slam' ? I.p[1] : this.pondY ?? I.p[1];
    const T = this.time;
    switch (I.kind) {
      case 'hull':
        if (!I.coarse && I.spray > 0 && I.vUp > SPRAY.minJet) {
          if (d < LIVE.sprayNear) C.emit(I, { lod, wind: [mean[0], mean[2]], budget });
          else C.emit(I, { far: true, wind: [mean[0], mean[2]], budget });
        }
        if (I.vUp > 1.5) this.foam.push({ x: I.p[0] + I.n[0] * 0.5, z: I.p[2] + I.n[1] * 0.5, t0: T, r0: 0.5 * I.width + 0.4, grow: 0.5 + 0.06 * I.runup, s: Math.min(0.9, 0.2 + I.vUp / 15), dur: 3 + Math.min(4, I.runup) });
        break;
      case 'bow':
        if (d < LIVE.sprayNear) C.emitFan(I, { lod, budget });
        break;
      case 'slam':
        if (d < LIVE.sprayNear) C.emitSplash(I, { lod, budget });
        this.foam.push({ x: I.p[0], z: I.p[2], t0: T, r0: 0.5 * I.width + 0.5, grow: 0.6, s: Math.min(0.9, 0.25 + I.vc / 8), dur: 4 });
        break;
      case 'splash':
        // (a round shot falling in: its column seen as far as impacts are, a few big parcels far
        // off; it may take a little more than the boats' share of the pool)
        if (I.shot) {
          C.emitColumn(I, { lod: d < LIVE.sprayNear ? lod : 1, far: d >= LIVE.sprayNear, budget: Math.max(budget, C.n + 40) });
          this.foam.push({ x: I.p[0], z: I.p[2], t0: T, r0: 1.2 * (I.r ?? 0.6) + 0.6, grow: 0.8, s: 0.9, dur: 6 });
        } else if (d < 90) C.emitSplash(I, { lod, budget });
        break;
      case 'wake':
        this.foam.push({ x: I.p[0], z: I.p[2], t0: T, r0: I.r, grow: 0.06, s: Math.min(0.35, I.s), dur: 5 });
        break;
    }
  }

  /** The white water on the sea (render/ocean.js): [x, z, radius, strength] for the strongest few. */
  setFoam(list) {
    const O = this.ocean;
    if (!O?.setSprayFoam) return;
    const now = this.time;
    const live = list
      .map((f) => {
        const a = (now - f.t0) / f.dur;
        return [f.x, f.z, f.r0 + f.grow * (now - f.t0) * (1 + (1 - a)), f.s * (1 - a) * Math.min(1, (now - f.t0) * 4)];
      })
      // (and what others lay on it this frame: the white water round the kraken's arms, render/kraken.js foamSpots)
      .concat(this.extraFoam ?? [])
      .sort((a, b) => b[3] - a[3])
      .slice(0, FOAM);
    O.setSprayFoam(live);
  }

  /** The parcels into the points' attributes (their optical thickness as the opacity). */
  fill(cam) {
    const C = this.cloud;
    const P = this.aPos.array, Sz = this.aSize.array, Al = this.aAlpha.array, Se = this.aSeed.array, Ki = this.aKind.array, Ag = this.aAge.array;
    let wet = 0;
    for (let k = 0; k < C.n; k++) {
      const x = C.px[k], y = C.py[k], z = C.pz[k];
      P[k * 3] = x;
      P[k * 3 + 1] = y;
      P[k * 3 + 2] = z;
      const kind = C.kind[k];
      const sig = C.sig[k];
      // τ = N π r² / (π σ²): N drops of radius r (from the water it holds, at its first radius)
      const r0 = C.r0[k], r = C.r[k];
      const N = (3 * C.m[k]) / (4 * Math.PI * 1000 * r0 * r0 * r0);
      const tau = (N * r * r) / (sig * sig);
      const age = C.age[k], life = C.life[k];
      const fadeIn = Math.min(1, age * 6 + 0.25);
      const fadeOut = Math.min(1, (life - age) / 1.5);
      let a = (1 - Math.exp(-0.5 * tau)) * fadeIn * fadeOut;
      if (kind === KIND.MIST || kind === KIND.FAR) a *= 0.8;
      if (kind === KIND.SHEET) a = Math.min(0.85, a + 0.3) * fadeOut;
      Al[k] = a;
      // the drawn size: twice its spread (a jet's column stretched by its speed)
      // (a cluster of drops is drawn as the cloud it makes: a little larger than its spread)
      Sz[k] = kind === KIND.JET ? 2.4 * sig + 0.12 * Math.abs(C.vy[k]) + 0.6 : kind === KIND.DROP ? 2.4 * sig + 0.5 : 2.2 * sig;
      Se[k] = C.seed[k];
      Ki[k] = kind === KIND.JET ? 1 : kind === KIND.FAR ? 3 : kind;
      Ag[k] = age;
      // you in it: wet
      const d = Math.hypot(x - cam[0], y - cam[1], z - cam[2]);
      if (d < sig + 1.5) wet += a * (kind === KIND.DROP ? 1 : 0.3);
    }
    const g = this.points.geometry;
    g.setDrawRange(0, C.n);
    for (const at of [this.aPos, this.aSize, this.aAlpha, this.aSeed, this.aKind, this.aAge]) {
      at.needsUpdate = true;
      at.clearUpdateRanges?.();
      at.addUpdateRange?.(0, C.n * at.itemSize);
    }
    this.wet = Math.min(1, this.wet * 0.97 + wet * 0.05);
    this.drops(this.wet);
  }

  /** Drops on the screen when you stand in the spray (a few blurred beads, running down; dry off). */
  drops(wet) {
    if (typeof document === 'undefined') return;
    if (!this.lensOn) wet = 0; // (only through your own eyes: the walk-through)
    if (!this.lens) {
      if (wet < 0.05) return;
      const el = document.createElement('div');
      el.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:5;overflow:hidden';
      document.body.appendChild(el);
      this.lens = { el, beads: [] };
    }
    const L = this.lens;
    if (wet > 0.05 && L.beads.length < 26 && Math.random() < wet * 0.6) {
      const b = document.createElement('div');
      const s = 8 + Math.random() * 26;
      b.style.cssText = `position:absolute;left:${Math.random() * 100}%;top:${Math.random() * 90}%;width:${s}px;height:${s * (1 + Math.random() * 0.3)}px;border-radius:50%;backdrop-filter:blur(3px) brightness(1.08);-webkit-backdrop-filter:blur(3px);background:radial-gradient(circle at 35% 30%,rgba(255,255,255,0.22),rgba(255,255,255,0.02) 55%,rgba(0,0,0,0.05))`;
      L.el.appendChild(b);
      L.beads.push({ el: b, life: 2 + Math.random() * 4, y: 0, v: Math.random() < 0.3 ? 8 + Math.random() * 20 : 0 });
    }
    for (let k = L.beads.length - 1; k >= 0; k--) {
      const b = L.beads[k];
      b.life -= 1 / 60;
      b.y += b.v / 60;
      b.el.style.transform = `translateY(${b.y}px)`;
      b.el.style.opacity = String(Math.min(1, b.life));
      if (b.life <= 0) {
        b.el.remove();
        L.beads.splice(k, 1);
      }
    }
  }

  dispose() {
    this.points.geometry.dispose();
    this.material.dispose();
    this.lens?.el.remove();
  }
}
