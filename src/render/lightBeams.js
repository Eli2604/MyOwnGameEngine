import * as THREE from 'three';

/**
 * A beam of light in the air: a torch's, a weapon light's, a flood light's, a car's headlights.
 * What is seen of a beam is the light the air throws sideways out of it toward the eye, so it is
 * there only where something in the air scatters: fog, mist, rain, smoke, dust. In clear air it is
 * next to nothing. It was a cone of flat, half-opaque beige with hard edges (MeshBasicMaterial,
 * additive at 4.5 %: on a black night, and through the night's open exposure, that is a pale solid).
 *
 * Now each beam is an open cone drawn additively by a small shader:
 *  - its strength is the air's (beamScatter: fog, rain, snow, dust, the smoke where the beam runs),
 *    less by day (a beam against a lit world is not seen), × the light's own strength;
 *  - it is brightest along its axis and fades to nothing at its rim (the line of sight through the
 *    cone is longest through its middle and nil at its edge: |n·v| of the cone's surface);
 *  - it fades along its length (the light spreads over a wider disc, and the air takes it) to
 *    nothing at its end, and comes in softly just off the lamp;
 *  - farther off it is fainter (the haze between, the scene's fog);
 *  - near the eye it fades (one's own torch: no wall of light in front of the eye).
 * Tiered (render/quality.js `beam`): 0 the smooth cone; 1 the smoke sampled along it, motes of dust
 * drifting through it; 2 more sides to the cone and a hot core along its axis.
 *
 *   beamScatter(air)          the air's scatter (0 .. BEAM_AIR.max): { fog, rain, snow, dust, smoke, day }
 *   beamGeometry(half, seg)   an open cone, its tip at the origin along +y, 1 m long (aT: 0 at the tip .. 1)
 *   beamMaterial(color, gain) its shader (the shared uniforms BEAM_UNIFORMS: the air, the time, the tier)
 *   makeLightBeam(o)          a mesh of both, which samples the smoke where it runs as it is drawn
 */
export const BEAM_AIR = { clear: 0.03, fog: 1.2, rain: 0.3, snow: 0.5, dust: 0.9, smoke: 1.4, day: 0.92, max: 1.6 };

/** The air's scatter for a beam (0 clear air .. max): fog 0..1, rain mm/h, snow 0..1, dust 0..1, smoke 0..1, day 0 night .. 1 day. */
export function beamScatter({ fog = 0, rain = 0, snow = 0, dust = 0, smoke = 0, day = 0 } = {}) {
  const A = BEAM_AIR;
  const c = (x) => Math.max(0, Math.min(1, x || 0));
  const s = A.clear + A.fog * c(fog) + A.rain * c(rain / 15) + A.snow * c(snow) + A.dust * c(dust) + A.smoke * c(smoke);
  // (by day the world round it is as bright as the beam: it is not seen)
  return Math.min(A.max, s) * (1 - A.day * c(day));
}

/** The shared uniforms: the air's scatter now, the time (the motes), the tier, the fog's density. */
export const BEAM_UNIFORMS = {
  uBeamAir: { value: beamScatter() },
  uBeamTime: { value: 0 },
  uBeamDust: { value: 1 },
  uBeamFogD: { value: 0 },
};
/** The tier (render/quality.js `beam`): 0, 1, 2. */
export const BEAM_TIER = { level: 1 };
/** Where the smoke is (set by the view: (x, y, z) world -> 0..1), for the beams drawn through it; day 0 night .. 1 day. */
export const BEAM_SMOKE = { at: null, day: 0 };

/** Set from the view's preset. */
export function setBeamTier(level = 1) {
  BEAM_TIER.level = Math.max(0, Math.min(2, Math.round(level)));
  BEAM_UNIFORMS.uBeamDust.value = BEAM_TIER.level >= 1 ? 1 : 0;
}

const GEOS = new Map();
/** An open cone (half angle `half` rad), its tip at the origin, along +y, 1 m long; aT 0 at the tip, 1 at its end. */
export function beamGeometry(half = 0.3, seg = BEAM_TIER.level >= 2 ? 32 : 16) {
  const key = `${half.toFixed(3)}:${seg}`;
  if (GEOS.has(key)) return GEOS.get(key);
  const g = new THREE.ConeGeometry(Math.tan(half), 1, seg, 6, true);
  g.translate(0, -0.5, 0);
  g.rotateX(Math.PI);
  const p = g.attributes.position;
  const t = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) t[i] = p.getY(i);
  g.setAttribute('aT', new THREE.BufferAttribute(t, 1));
  g.computeBoundingSphere();
  GEOS.set(key, g);
  return g;
}

const vert = /* glsl */ `
attribute float aT;
varying float vT;
varying vec3 vN;
varying vec3 vV;
varying vec3 vW;
void main() {
  vT = aT;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = -mv.xyz;
  vW = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * mv;
}`;
const frag = /* glsl */ `
uniform vec3 uColor;
uniform float uGain;
uniform float uSmoke;
uniform float uCore;
uniform float uBeamAir;
uniform float uBeamTime;
uniform float uBeamDust;
uniform float uBeamFogD;
varying float vT;
varying vec3 vN;
varying vec3 vV;
varying vec3 vW;
float h3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float n3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1, 0, 0)), f.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), f.x), mix(h3(i + vec3(0, 1, 1)), h3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
void main() {
  float dist = length(vV);
  vec3 v = vV / max(dist, 1e-4);
  // through its middle the most air, at its rim none
  float across = abs(dot(normalize(vN), v));
  float edge = across * across * (3.0 - 2.0 * across);
  // in softly off the lamp, spread and taken by the air along its length, nothing at its end
  float t = clamp(vT, 0.0, 1.0);
  float along = smoothstep(0.0, 0.08, t) * (1.0 - t) * (1.0 - t) / (0.5 + 2.0 * t);
  // the hot core along its axis (the higher tier)
  along *= 1.0 + uCore * pow(across, 6.0);
  // motes of dust and the air's eddies drifting through it
  float dust = 1.0;
  if (uBeamDust > 0.5) dust = 0.7 + 0.6 * n3(vW * 2.3 + vec3(0.0, uBeamTime * 0.25, uBeamTime * 0.13));
  // the haze between it and the eye; near the eye, gone (one's own torch)
  float haze = exp(-pow(uBeamFogD * dist, 2.0));
  float nearK = smoothstep(0.15, 1.2, dist);
  float k = uGain * (uBeamAir + uSmoke) * edge * along * dust * haze * nearK;
  gl_FragColor = vec4(uColor * k, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** The shader of a beam: its colour, its gain (× the light's strength). */
export function beamMaterial(color = '#fff1d0', gain = 0.06) {
  return new THREE.ShaderMaterial({
    uniforms: { ...BEAM_UNIFORMS, uColor: { value: new THREE.Color(color) }, uGain: { value: gain }, uSmoke: { value: 0 }, uCore: { value: BEAM_TIER.level >= 2 ? 1.2 : 0 } },
    vertexShader: vert,
    fragmentShader: frag,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
  });
}

const _p = new THREE.Vector3();
const _d = new THREE.Vector3();
/**
 * A beam mesh: half angle, colour, gain, length (its scale). On the middle tier and up, as it is drawn
 * it looks for smoke at three points along it (BEAM_SMOKE.at) and is that much brighter.
 */
export function makeLightBeam({ half = 0.3, color = '#fff1d0', gain = 0.06, len = 9 } = {}) {
  const m = new THREE.Mesh(beamGeometry(half), beamMaterial(color, gain));
  m.userData.len = len;
  m.renderOrder = 4;
  m.frustumCulled = true;
  m.raycast = () => {};
  m.onBeforeRender = () => {
    const U = m.material.uniforms;
    U.uCore.value = BEAM_TIER.level >= 2 ? 1.2 : 0;
    if (BEAM_TIER.level < 1 || !BEAM_SMOKE.at) {
      U.uSmoke.value = 0;
      return;
    }
    m.getWorldPosition(_p);
    _d.set(0, 1, 0).transformDirection(m.matrixWorld);
    const L = m.scale.y;
    let s = 0;
    for (const f of [0.15, 0.4, 0.7]) s = Math.max(s, BEAM_SMOKE.at(_p.x + _d.x * L * f, _p.y + _d.y * L * f, _p.z + _d.z * L * f) || 0);
    U.uSmoke.value = BEAM_AIR.smoke * Math.min(1, s) * (1 - BEAM_AIR.day * Math.max(0, Math.min(1, BEAM_SMOKE.day)));
  };
  return m;
}

/** The smoke at a world point of a world's air (0..1 of a thick cloud): the beams' sampler. */
export function smokeIn(w, x, y, z) {
  if (!w?.smoke || !w.ah || !w.airIdx) return 0;
  const ax = Math.floor(x / w.ah), ay = Math.floor(y / w.ah), az = Math.floor(z / w.ah);
  if (ax < 0 || ay < 0 || az < 0 || ax >= w.anx || ay >= w.any || az >= w.anz) return 0;
  return Math.min(1, ((8700 * w.smoke[w.airIdx(ax, ay, az)]) / w.ah ** 3) * 0.6);
}
