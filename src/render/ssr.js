import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import RULES from '../files/rules/ssr.json' with { type: 'json' };
import { MAT_GLOBAL } from './materials.js';
import { SO_GLSL } from './specularOcclusion.js';

/**
 * Screen-space reflections on the WebGL path (AAA-14, WP-SSR; docs/engine/rendering/reflections-and-mirrors.md; the
 * numbers: src/files/rules/ssr.json, the tier's in render/quality.js TIER_SECTIONS.ssr). One pass of render/post.js's
 * chain (SSRPass), after the ambient occlusion, the late overlay and TAA's motion, before the media, the firefly guard,
 * the bloom and the tone mapping; it never draws the scene: it reads what the scene's draw left.
 *
 *   inputs    the frame's colour so far (linear HDR: the scene, its AO, the flames over it), the scene's depth (the
 *             target's depth texture, as GTAO reads it), the scene's material output (its third colour output, RG8:
 *             R the roughness, G 0 where nothing is traced else 0.5 + 0.5 × metalness; written by every lit program
 *             through render/velocity.js's hook, only while this pass is on: materialWrites)
 *   trace     at the tier's res (half a side: a quarter of the pixels), into a target of its own (RGBA16F): the
 *             surface's view position from the depth, its normal from the depth (GTAO's: the nearer neighbour on each
 *             axis), the reflected ray jittered by a GGX sample of its roughness (a new one each frame: the TAA averages
 *             them into the glossy blur), marched linearly in view space (ssrMarch: denser near the surface), the hit
 *             refined by halving; the hit's colour × the weight (the Fresnel × the fades × the wet ground's lift),
 *             premultiplied, the weight in alpha
 *   composite at the frame's resolution, over the frame (premultiplied blend: what it found replaces that share of
 *             the pixel; where the ray missed the weight is 0 and the sky's or the probe's reflection the surface was
 *             drawn with stays): the four nearest half-resolution texels weighted by the depth against the pixel's
 *             (bilateral); plain bilinear where the scene's depth is the frame's own target (no AO: it cannot be read
 *             while drawn into)
 *
 * Skipped: the sky, the water's surfaces (their planar mirror: render/waterMirror.js), materials with SSR_SKIP
 * (render/velocity.js ssrSkip), blended surfaces (glass, the sea), anything rougher than the tier's maxRough.
 *
 *   ssrConfig(tier, { taa })   → the tier's numbers with on (and why not)
 *   ssrMarch(o)                the march on the CPU (the shader's, for the tests): → { hit, uv, t, err }
 *   ssrWeight(o)               the weight of a found reflection (the shader's)
 */

export const SSR_RULES = RULES;
const T = { ...RULES.tiers };
delete T._;
/** The tier table (ultra .. lowest): on, res, steps, refine, maxDist, maxRough. */
export const SSR_TIERS = T;
/** The most steps and halvings the shader's loops run (a tier's own are uniforms within them). */
export const SSR_MAX_STEPS = 64;
export const SSR_MAX_REFINE = 8;

/**
 * A tier's SSR (render/quality.js TIER_SECTIONS.ssr): its numbers, on only where the tier has it and the TAA is on
 * (taa: whether the chain's TAA is on now: the jitter is resolved by it, and the material output is drawn by the
 * velocity hook). → { ...tier, on, why }
 */
export function ssrConfig(tier, { taa = true, off = false } = {}) {
  const t = tier ?? SSR_TIERS.medium;
  const why = !t.on ? 'not on this tier' : off ? 'off for this view' : !taa ? 'needs the TAA (its jitter, the velocity hook)' : '';
  return { ...t, steps: Math.min(SSR_MAX_STEPS, t.steps | 0), refine: Math.min(SSR_MAX_REFINE, t.refine | 0), on: !why, why };
}

// ---- the march (the shader's SSR_TRACE, on the CPU for the tests) ----

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const addS = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** reflect(I, N) as GLSL's */
export const reflect3 = (I, N) => addS(I, N, -2 * dot3(N, I));

/**
 * One ray marched (the shader's loop): O the start (view space, already off the surface by the bias), R its direction
 * (unit), project(Q) → [u, v] or null (behind the eye), sceneZ([u, v]) → the depth buffer's view-space z there (null:
 * the sky). steps samples at t = (i / steps)^grow × maxDist; a hit where the sample lies behind the buffer by less than
 * thickness + thickGrow × its distance + how far the ray went in depth since the last sample (a step that crossed the
 * surface is a hit, however long it was); refined by `refine` halvings between the last sample and the hit.
 * → { hit, uv, t, err (m behind the buffer), off (it left the screen) }
 */
export function ssrMarch({ O, R, project, sceneZ, steps, refine, maxDist, grow = RULES.march.grow, thickness = RULES.march.thickness, thickGrow = RULES.march.thickGrow }) {
  let prev = 0;
  const at = (t) => {
    const Q = addS(O, R, t);
    const uv = project(Q);
    if (!uv || uv[0] < 0 || uv[0] > 1 || uv[1] < 0 || uv[1] > 1) return { off: true };
    const z = sceneZ(uv);
    if (z == null) return { uv, sky: true };
    return { uv, dz: z - Q[2], th: thickness + thickGrow * -Q[2] };
  };
  for (let i = 1; i <= steps; i++) {
    const t = Math.pow(i / steps, grow) * maxDist;
    const s = at(t);
    if (s.off) return { hit: false, off: true };
    if (s.sky || !(s.dz > 0)) {
      prev = t;
      continue;
    }
    if (s.dz >= s.th + Math.abs(R[2]) * (t - prev)) {
      // (behind something nearer than the ray: it passed behind it, not into it)
      prev = t;
      continue;
    }
    let lo = prev, hi = t, best = s;
    for (let k = 0; k < refine; k++) {
      const mid = (lo + hi) / 2;
      const m = at(mid);
      if (!m.off && !m.sky && m.dz > 0) {
        hi = mid;
        best = m;
      } else lo = mid;
    }
    return { hit: true, uv: best.uv, t: hi, err: best.dz, th: best.th };
  }
  return { hit: false };
}

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * The weight a found reflection gets (the shader's): uv the hit, t its distance of maxDist, Rz the ray's view-space z,
 * err / th its depth error and thickness, rough, metal, NdotV, up (the normal's dot with straight up), wet (the scene's).
 */
export function ssrWeight({ uv, t, maxDist, Rz, err = 0, th = 1, rough = 0, maxRough = 0.6, metal = 0, NdotV = 1, up = 0, wet = 0 }, R = RULES) {
  const F = R.fade;
  const e = Math.min(uv[0], 1 - uv[0], uv[1], 1 - uv[1]);
  const conf =
    smooth(0, F.screen, e) *
    (1 - smooth(1 - F.far, 1, t / maxDist)) *
    (1 - smooth(F.toward, F.toward + 0.3, Rz)) *
    (1 - F.edge * Math.min(1, Math.max(0, err / th))) *
    (1 - smooth(R.rough.fadeFrom, maxRough, rough));
  const f0 = R.mix.f0 + (1 - R.mix.f0) * metal;
  const fres = f0 + (1 - f0) * Math.pow(1 - Math.min(1, Math.max(0, NdotV)), 5);
  const lift = 1 + R.mix.wetLift * wet * smooth(R.mix.upFrom, R.mix.upTo, up);
  return Math.min(R.mix.max, conf * fres * R.mix.intensity * lift);
}

// ---- the shaders ----

const f = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(v));

const VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** The trace (half resolution): see the head. */
export const SSR_TRACE = /* glsl */ `
#define MAX_STEPS ${SSR_MAX_STEPS}
#define MAX_REFINE ${SSR_MAX_REFINE}
#define GROW ${f(RULES.march.grow)}
#define THICK ${f(RULES.march.thickness)}
#define THICK_GROW ${f(RULES.march.thickGrow)}
#define BIAS ${f(RULES.march.bias)}
#define JITTER ${f(RULES.rough.jitter)}
#define FADE_FROM ${f(RULES.rough.fadeFrom)}
#define F_SCREEN ${f(RULES.fade.screen)}
#define F_FAR ${f(RULES.fade.far)}
#define F_TOWARD ${f(RULES.fade.toward)}
#define F_EDGE ${f(RULES.fade.edge)}
#define F0_DIEL ${f(RULES.mix.f0)}
#define INTENSITY ${f(RULES.mix.intensity)}
#define MAX_W ${f(RULES.mix.max)}
#define WET_LIFT ${f(RULES.mix.wetLift)}
#define UP_FROM ${f(RULES.mix.upFrom)}
#define UP_TO ${f(RULES.mix.upTo)}
${SO_GLSL}
uniform sampler2D tColor;
uniform highp sampler2D tDepth;
uniform sampler2D tMat;
uniform mat4 uProj;
uniform mat4 uProjInv;
uniform vec3 uUp;
uniform vec4 uMatWx;
uniform vec2 uFull;
uniform float uSteps, uRefine, uMaxDist, uMaxRough, uFrame;
// (AAA-24, WP-FOG: the screen's AO, GTAO's, and how much of Lagarde's specular occlusion to put on the reflection: render/specularOcclusion.js)
uniform sampler2D tAO;
uniform float uSO, uAOI;
// (WP-FOG2: GTAO's bent normal in its green and blue: the reflection's cone against the open cone round it, in place of Lagarde's)
uniform float uBent;
varying vec2 vUv;

float ssrDepth(vec2 uv) { return textureLod(tDepth, uv, 0.0).r; }
vec3 ssrView(vec2 uv, float d) {
  vec4 v = uProjInv * vec4(vec3(uv, d) * 2.0 - 1.0, 1.0);
  return v.xyz / v.w;
}
// (GTAO's: on each axis the neighbour nearer in depth, so an edge does not bend the normal)
vec3 ssrNormal(vec2 uv, float c0, vec3 P) {
  vec2 px = 1.0 / uFull;
  float l1 = ssrDepth(uv - vec2(px.x, 0.0)), r1 = ssrDepth(uv + vec2(px.x, 0.0));
  float b1 = ssrDepth(uv - vec2(0.0, px.y)), t1 = ssrDepth(uv + vec2(0.0, px.y));
  vec3 dpdx = abs(c0 - l1) < abs(c0 - r1) ? P - ssrView(uv - vec2(px.x, 0.0), l1) : ssrView(uv + vec2(px.x, 0.0), r1) - P;
  vec3 dpdy = abs(c0 - b1) < abs(c0 - t1) ? P - ssrView(uv - vec2(0.0, px.y), b1) : ssrView(uv + vec2(0.0, px.y), t1) - P;
  return normalize(cross(dpdx, dpdy));
}
float ssrHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
// a half vector of GGX's lobe round N (alpha = roughness²)
vec3 ssrGgx(vec3 N, float a, vec2 xi) {
  float phi = 6.2831853 * xi.x;
  float c = sqrt((1.0 - xi.y) / (1.0 + (a * a - 1.0) * xi.y));
  float s = sqrt(max(0.0, 1.0 - c * c));
  vec3 up = abs(N.z) < 0.999 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
  vec3 tx = normalize(cross(up, N));
  vec3 ty = cross(N, tx);
  return normalize(tx * (s * cos(phi)) + ty * (s * sin(phi)) + N * c);
}
// a point of the ray: its uv (z: 1 on the screen), the buffer's z there minus its own (w)
vec4 ssrAt(vec3 Q) {
  vec4 c = uProj * vec4(Q, 1.0);
  if (c.w <= 0.0) return vec4(0.0, 0.0, -1.0, 0.0);
  vec2 q = c.xy / c.w * 0.5 + 0.5;
  if (any(lessThan(q, vec2(0.0))) || any(greaterThan(q, vec2(1.0)))) return vec4(q, -1.0, 0.0);
  float d = ssrDepth(q);
  if (d >= 1.0) return vec4(q, 0.0, -1.0);
  return vec4(q, 1.0, ssrView(q, d).z - Q.z);
}
void main() {
  vec2 uv = vUv;
  float d0 = ssrDepth(uv);
  vec2 m = textureLod(tMat, uv, 0.0).rg;
  if (d0 >= 1.0 || m.g < 0.25 || m.r >= uMaxRough) { gl_FragColor = vec4(0.0); return; }
  float rough = m.r, metal = clamp((m.g - 0.5) * 2.0, 0.0, 1.0);
  vec3 P = ssrView(uv, d0);
  vec3 N = ssrNormal(uv, d0, P);
  vec3 V = normalize(P);
  if (dot(N, V) > 0.0) N = -N;
  // the ray: jittered by the roughness's lobe, a new sample each frame (the TAA's average is the glossy blur)
  vec2 xi = vec2(ssrHash(gl_FragCoord.xy + uFrame * vec2(17.0, 59.0)), ssrHash(gl_FragCoord.yx * 1.37 + uFrame * vec2(41.0, 7.0)));
  float a = rough * rough * JITTER;
  vec3 H = a > 1e-4 ? ssrGgx(N, a, xi) : N;
  vec3 R = reflect(V, H);
  if (dot(R, N) <= 0.0) R = reflect(V, N);
  vec3 O = P + N * BIAS;
  float prevT = 0.0, hitT = -1.0;
  vec4 hs = vec4(0.0);
  for (int i = 1; i <= MAX_STEPS; i++) {
    if (float(i) > uSteps) break;
    float t = pow(float(i) / uSteps, GROW) * uMaxDist;
    vec3 Q = O + R * t;
    vec4 s = ssrAt(Q);
    if (s.z < 0.0) break;
    // (the thickness, and the depth the ray went since the last sample: a long step that crossed the surface)
    float th = THICK + THICK_GROW * -Q.z + abs(R.z) * (t - prevT);
    if (s.z > 0.5 && s.w > 0.0 && s.w < th) {
      float lo = prevT, hi = t;
      hs = s;
      for (int k = 0; k < MAX_REFINE; k++) {
        if (float(k) >= uRefine) break;
        float mid = 0.5 * (lo + hi);
        vec4 sm = ssrAt(O + R * mid);
        if (sm.z > 0.5 && sm.w > 0.0) { hi = mid; hs = sm; } else lo = mid;
      }
      hitT = hi;
      break;
    }
    prevT = t;
  }
  if (hitT < 0.0) { gl_FragColor = vec4(0.0); return; }
  // the fades: the screen's edge, the ray's far end, a ray back to the eye, a hit far behind the buffer, the roughness
  vec2 h = hs.xy;
  float e = min(min(h.x, 1.0 - h.x), min(h.y, 1.0 - h.y));
  float thh = THICK + THICK_GROW * -(O + R * hitT).z;
  float conf = smoothstep(0.0, F_SCREEN, e) * (1.0 - smoothstep(1.0 - F_FAR, 1.0, hitT / uMaxDist))
    * (1.0 - smoothstep(F_TOWARD, F_TOWARD + 0.3, R.z)) * (1.0 - F_EDGE * clamp(hs.w / thh, 0.0, 1.0))
    * (1.0 - smoothstep(FADE_FROM, uMaxRough, rough));
  float f0 = mix(F0_DIEL, 1.0, metal);
  float fres = f0 + (1.0 - f0) * pow(1.0 - clamp(dot(N, -V), 0.0, 1.0), 5.0);
  float lift = 1.0 + WET_LIFT * uMatWx.x * smoothstep(UP_FROM, UP_TO, dot(N, uUp));
  float w = min(MAX_W, conf * fres * INTENSITY * lift);
  // (specular occlusion: a crease, the underside of an eave does not mirror what the ray found there)
  if (uSO > 0.0) {
    vec4 aoT = textureLod(tAO, uv, 0.0);
    float aoV = mix(1.0, aoT.r, uAOI);
    float so = soLagarde(dot(N, -V), aoV, rough);
    if (uBent > 0.0) so = mix(so, soCones(soBent(aoT.gb, -V), N, reflect(V, N), aoV, rough), uBent);
    w *= mix(1.0, so, uSO);
  }
  vec3 col = textureLod(tColor, h, 0.0).rgb;
  // (a metal's reflection in its own colour: the hue of what it was drawn with)
  vec3 base = textureLod(tColor, uv, 0.0).rgb;
  float bl = dot(base, vec3(0.2126, 0.7152, 0.0722));
  col *= mix(vec3(1.0), clamp(base / max(bl, 1e-3), 0.0, 2.0), metal);
  col = clamp(col, vec3(0.0), vec3(6.0e4));
  gl_FragColor = vec4(col * w, w);
}`;

/** The composite (full resolution, blended over the frame: premultiplied): see the head. */
export const SSR_COMPOSITE = /* glsl */ `
#define DEPTH_K ${f(RULES.upsample.depthK)}
uniform sampler2D tSsr;
uniform highp sampler2D tDepth;
uniform mat4 uProjInv;
uniform vec2 uHalf;
uniform float uBilateral;
varying vec2 vUv;
float cz(vec2 uv, float d) { vec4 v = uProjInv * vec4(vec3(uv, d) * 2.0 - 1.0, 1.0); return -v.z / v.w; }
void main() {
  if (uBilateral < 0.5) { gl_FragColor = texture2D(tSsr, vUv); return; }
  float d = textureLod(tDepth, vUv, 0.0).r;
  if (d >= 1.0) { gl_FragColor = vec4(0.0); return; }
  float z = cz(vUv, d);
  vec2 p = vUv * uHalf - 0.5;
  vec2 fr = fract(p);
  ivec2 b = ivec2(floor(p));
  ivec2 top = ivec2(uHalf) - 1;
  vec4 acc = vec4(0.0);
  float ws = 0.0;
  for (int j = 0; j < 2; j++)
    for (int i = 0; i < 2; i++) {
      ivec2 k = clamp(b + ivec2(i, j), ivec2(0), top);
      vec2 kuv = (vec2(k) + 0.5) / uHalf;
      float kd = textureLod(tDepth, kuv, 0.0).r;
      float kz = kd >= 1.0 ? 1e9 : cz(kuv, kd);
      float wb = (i == 1 ? fr.x : 1.0 - fr.x) * (j == 1 ? fr.y : 1.0 - fr.y);
      float w = wb * exp(-abs(kz - z) / (DEPTH_K * z)) + 1e-5 * wb;
      acc += texelFetch(tSsr, k, 0) * w;
      ws += w;
    }
  gl_FragColor = acc / max(ws, 1e-6);
}`;

/**
 * The pass (render/post.js `ssr`, between TAA's motion and the media): the trace into its own half-resolution target,
 * then the composite blended over the frame (the read buffer: no swap). Switched by post.js configure (enabled);
 * configure(cfg) takes ssrConfig's numbers.
 */
export class SSRPass extends Pass {
  constructor(post) {
    super();
    this.post = post;
    this.needsSwap = false;
    this.enabled = false;
    this.cfg = ssrConfig(SSR_TIERS.high);
    this.target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.target.texture.name = 'ssr.trace';
    this.full = new THREE.Vector2(4, 4);
    this.frame = 0;
    this.upView = new THREE.Vector3(0, 1, 0);
    this.traceMat = new THREE.ShaderMaterial({
      name: 'ssr.trace',
      uniforms: {
        tColor: { value: null },
        tDepth: { value: null },
        tMat: { value: null },
        uProj: { value: new THREE.Matrix4() },
        uProjInv: { value: new THREE.Matrix4() },
        uUp: { value: this.upView },
        // (the scene's wetness, render/materials.js setMaterialWeather: the very uniform the materials read)
        uMatWx: MAT_GLOBAL.uMatWx,
        uFull: { value: this.full },
        uSteps: { value: 32 },
        uRefine: { value: 4 },
        uMaxDist: { value: 40 },
        uMaxRough: { value: 0.6 },
        uFrame: { value: 0 },
        tAO: { value: null },
        uSO: { value: 0 },
        uBent: { value: 0 },
        uAOI: { value: 1 },
      },
      vertexShader: VERT,
      fragmentShader: SSR_TRACE,
      depthTest: false,
      depthWrite: false,
    });
    this.compMat = new THREE.ShaderMaterial({
      name: 'ssr.composite',
      uniforms: {
        tSsr: { value: this.target.texture },
        tDepth: { value: null },
        uProjInv: { value: new THREE.Matrix4() },
        uHalf: { value: new THREE.Vector2(4, 4) },
        uBilateral: { value: 1 },
      },
      vertexShader: VERT,
      fragmentShader: SSR_COMPOSITE,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
    });
    this.traceQuad = new FullScreenQuad(this.traceMat);
    this.compQuad = new FullScreenQuad(this.compMat);
  }

  /** The tier's numbers (ssrConfig's). */
  configure(cfg) {
    this.cfg = cfg;
    const U = this.traceMat.uniforms;
    U.uSteps.value = Math.max(1, cfg.steps || 1);
    U.uRefine.value = cfg.refine || 0;
    U.uMaxDist.value = cfg.maxDist || 1;
    U.uMaxRough.value = cfg.maxRough || 0;
    this.setSize(this.full.x, this.full.y);
  }

  setSize(w, h) {
    this.full.set(Math.max(1, w), Math.max(1, h));
    const r = this.cfg?.res || 0.5;
    const W = Math.max(1, Math.ceil(w * r)), H = Math.max(1, Math.ceil(h * r));
    if (this.target.width !== W || this.target.height !== H) this.target.setSize(W, H);
    this.compMat.uniforms.uHalf.value.set(W, H);
  }

  render(renderer, writeBuffer, readBuffer) {
    const P = this.post;
    const S = P.sceneTarget ?? readBuffer;
    const mat = S.textures?.[2];
    if (!mat || !S.depthTexture) return;
    const cam = P.camera;
    const U = this.traceMat.uniforms;
    // (the camera's projection as the scene was drawn this frame: jittered by the TAA)
    U.uProj.value.copy(cam.projectionMatrix);
    U.uProjInv.value.copy(cam.projectionMatrixInverse);
    this.upView.set(0, 1, 0).transformDirection(cam.matrixWorldInverse);
    U.tColor.value = readBuffer.texture;
    U.tDepth.value = S.depthTexture;
    U.tMat.value = mat;
    U.uFrame.value = this.frame = (this.frame + 1) % 1024;
    // (AAA-24: the reflection under the AO's specular occlusion where the tier has it and the AO ran: render/specularOcclusion.js)
    const so = P.soOn && P.ao?.enabled && P.ao.pdRenderTarget ? P.soStrength || 0 : 0;
    U.tAO.value = so ? P.ao.pdRenderTarget.texture : null;
    U.uSO.value = so;
    U.uBent.value = so && P.ao?.userData?.bent ? P.bentStrength || 0 : 0;
    U.uAOI.value = P.ao?.blendIntensity ?? 1;
    const auto = renderer.autoClear;
    try {
      renderer.setRenderTarget(this.target);
      renderer.autoClear = true;
      this.traceQuad.render(renderer);
      // the composite over the frame; the scene's depth read only where it is not the target drawn into (after the AO)
      const C = this.compMat.uniforms;
      const bilateral = S !== readBuffer;
      C.tDepth.value = bilateral ? S.depthTexture : null;
      C.uBilateral.value = bilateral ? 1 : 0;
      C.uProjInv.value.copy(cam.projectionMatrixInverse);
      renderer.setRenderTarget(this.renderToScreen ? null : readBuffer);
      renderer.autoClear = false;
      this.compQuad.render(renderer);
    } finally {
      renderer.autoClear = auto;
    }
  }

  dispose() {
    this.target.dispose();
    this.traceMat.dispose();
    this.compMat.dispose();
    this.traceQuad.dispose();
    this.compQuad.dispose();
  }
}
