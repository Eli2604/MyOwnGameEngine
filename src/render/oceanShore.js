import * as THREE from 'three';

/**
 * The sea near the shore (PLAN3 CX; render/ocean.js uses it): its waves shoal, turn and break as
 * the simulation has them (sim/seaState.js).
 *
 *  - Shoaling: the open sea's waves by the depth under them, Ks = 1 / √(2·n·tanh k·h) (k by
 *    Fenton and McKee's explicit dispersion), no higher than 0.78 of the depth (broken), at least
 *    12 %: oShoalDamp, the same rule as sim/seaState.js shoalFactor.
 *  - Refraction: in water shallower than ~0.4 of their deep-water length the open sea's waves give
 *    way to the shore's wave: its crests the lines of equal travel time to the shore (the
 *    simulation's sea floor field, sim/seaState.js seaFloor: a texture of it here), running in
 *    along its slope at the speed the depth gives, higher by shoaling and by the rays bunching
 *    (Kr = √(cos θ0 / cos θ), θ by Snell's law), steeper as they go.
 *  - Breaking: where the wave would be over 0.78 of the depth it breaks: spilling (a gentle
 *    beach, a steep sea: white water tumbling down the front of the crest, the surf zone white)
 *    or plunging (a steeper beach, a long swell: a sharp curling crest thrown forward, a line of
 *    white where it lands), by the Iribarren number of the beach's slope.
 */
export const SHORE_UNIFORMS = {
  uShoreTex: { value: null },
  uShoreOn: { value: 0 },
  uTp: { value: 4 },
};

/** The shore's texture (travel time s, the floor's slope) from the simulation's sea floor field. */
export class ShoreField {
  constructor() {
    this.tex = null;
    this.version = -1;
  }
  update(world) {
    const F = world?.seaFloor;
    if (!F || world.sea?.box?.[2] - world.sea?.box?.[0] > 0.01 || world.sea?.deep) {
      SHORE_UNIFORMS.uShoreOn.value = 0;
      return;
    }
    if (F === this.seen && F.version === this.version) return;
    this.seen = F;
    this.version = F.version;
    const n = F.nx * F.nz;
    if (!this.data || this.data.length !== n * 4 || this.tex?.image.width !== F.nx) {
      this.tex?.dispose();
      this.data = new Uint16Array(n * 4);
      this.tex = new THREE.DataTexture(this.data, F.nx, F.nz, THREE.RGBAFormat, THREE.HalfFloatType);
      this.tex.magFilter = THREE.LinearFilter;
      this.tex.minFilter = THREE.LinearFilter;
      this.tex.wrapS = this.tex.wrapT = THREE.ClampToEdgeWrapping;
      SHORE_UNIFORMS.uShoreTex.value = this.tex;
    }
    const h = THREE.DataUtils.toHalfFloat;
    for (let c = 0; c < n; c++) {
      this.data[c * 4] = h(F.time[c]);
      this.data[c * 4 + 1] = h(F.slope[c]);
      this.data[c * 4 + 2] = h(F.depth[c]);
      this.data[c * 4 + 3] = h(1);
    }
    this.tex.needsUpdate = true;
    SHORE_UNIFORMS.uShoreOn.value = 1;
  }
  dispose() {
    this.tex?.dispose();
    this.tex = null;
    SHORE_UNIFORMS.uShoreOn.value = 0;
  }
}

/**
 * GLSL (after the ocean's own uniforms: uHs, uTime, uDir, uSteep, uDepthBox): oShoalDamp(depth),
 * oShore(xz, depth, out n, out brk, out m) → the shore wave's displacement.
 */
export const SHORE_GLSL = /* glsl */ `
uniform sampler2D uShoreTex;
uniform float uShoreOn, uTp;
// k·h of a wave of period uTp in h m of water (Fenton and McKee)
float oKh(float h) {
  float om = 6.2831853 / uTp;
  float kh0 = max(1e-4, om * om / 9.81 * h);
  return kh0 / pow(tanh(pow(kh0, 0.75)), 0.6666667);
}
// shoaling: the height over the open sea's
float oKs(float h) {
  float kh = min(oKh(max(h, 0.02)), 8.0);
  float n = 0.5 * (1.0 + 2.0 * kh / sinh(2.0 * kh));
  return inversesqrt(2.0 * n * tanh(kh));
}
float oShoalDamp(float depth) {
  if (depth > 0.6 * uTp * uTp) return 1.0;
  return clamp(min(max(1.0, oKs(depth)), 0.78 * max(depth, 0.0) / max(uHs, 0.03)), 0.12, 1.6);
}
// the shore's wave at xz (water depth deep): its displacement; n its normal, brk how hard it breaks
// (0..1, + 2 when plunging), m its share against the open sea's waves
vec3 oShore(vec2 xz, float depth, out vec3 n, out float brk, out float m) {
  n = vec3(0.0, 1.0, 0.0);
  brk = 0.0;
  m = 0.0;
  if (uShoreOn < 0.5 || depth <= 0.0) return vec3(0.0);
  vec2 size = uDepthBox.zw - uDepthBox.xy;
  vec2 uv = (xz - uDepthBox.xy) / size;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return vec3(0.0);
  float L0 = 1.5613 * uTp * uTp;
  m = 1.0 - smoothstep(0.15 * L0, 0.4 * L0, depth);
  // (fading in from the field's edge: the waves come in from the open sea there)
  vec2 inside = min(uv, 1.0 - uv) * size;
  m *= smoothstep(0.0, 6.0, min(inside.x, inside.y));
  if (m <= 0.0) return vec3(0.0);
  vec4 s = texture2D(uShoreTex, uv);
  vec2 e = vec2(0.6) / size;
  float tx = texture2D(uShoreTex, uv + vec2(e.x, 0.0)).r - texture2D(uShoreTex, uv - vec2(e.x, 0.0)).r;
  float tz = texture2D(uShoreTex, uv + vec2(0.0, e.y)).r - texture2D(uShoreTex, uv - vec2(0.0, e.y)).r;
  vec2 g = vec2(tx, tz);
  float gl = length(g);
  if (gl < 1e-5) {
    m = 0.0;
    return vec3(0.0);
  }
  vec2 d = -g / gl; // towards the shore
  float om = 6.2831853 / uTp;
  float kh = oKh(depth);
  float k = kh / max(depth, 0.02);
  // refraction: the open sea's crests at theta0 to the shore's normal, turned to theta here
  float c0 = 9.81 / om, c = om / k;
  float ct0 = max(0.2, dot(uDir, d));
  float st = clamp(sqrt(1.0 - ct0 * ct0) * c / c0, 0.0, 0.999);
  float Kr = sqrt(ct0 / sqrt(1.0 - st * st));
  float H0 = uHs * oKs(depth) * Kr;
  float Hb = 0.78 * depth;
  float H = min(H0, Hb);
  brk = smoothstep(0.85, 1.0, H0 / max(Hb, 1e-3));
  // spilling or plunging: the Iribarren number of the beach's slope
  float xi = s.g / sqrt(max(uHs, 0.03) / L0);
  float plunge = smoothstep(0.4, 0.7, xi);
  float a = 0.5 * H;
  float ph = om * (s.r + uTime);
  float sp = sin(ph), cp = cos(ph);
  // steeper as it shoals (the Gerstner crest's sharpness Q·k·a), sharpest as it breaks
  float qa = clamp(0.35 + 0.5 * brk + 0.1 * plunge * brk, 0.0, 0.95) * min(1.0, k * a * 8.0) / k;
  vec3 disp = vec3(d.x * qa * cp, -a * sp, d.y * qa * cp);
  vec2 sl = d * (a * k * cp);
  n = normalize(vec3(-sl.x, 1.0, -sl.y));
  brk += 2.0 * plunge * step(0.01, brk);
  return disp;
}
// the white water of the shore's wave breaking: on its crest and front (spilling: down the whole
// front, the surf zone white behind it; plunging: a sharp line where the curl lands)
float oShoreFoam(vec2 xz, float depth, float brk, float m) {
  if (m <= 0.0 || brk <= 0.0) return 0.0;
  vec2 uv = (xz - uDepthBox.xy) / (uDepthBox.zw - uDepthBox.xy);
  float ph = 6.2831853 / uTp * (texture2D(uShoreTex, uv).r + uTime);
  float plunge = step(2.0, brk);
  float b = brk - 2.0 * plunge;
  float crest = -sin(ph); // 1 on the crest
  float front = -cos(ph); // > 0 on its shoreward face
  float spill = smoothstep(0.3, 0.9, crest) * smoothstep(-0.2, 0.6, front) + 0.35 * smoothstep(-0.2, 0.8, crest);
  float curl = smoothstep(0.75, 0.98, front) * smoothstep(-0.2, 0.4, crest) * 1.2 + 0.25 * smoothstep(0.0, 1.0, crest);
  return clamp(mix(spill, curl, plunge) * b * m, 0.0, 1.0);
}
`;
