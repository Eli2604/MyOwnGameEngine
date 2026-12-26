import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { GROUND_FOG_ZONES, GROUND_FOG_DENSITY } from './weatherZones.js';

/**
 * The participating media in one pass (PLAN3 EB; docs/engine/engine-audit.md §7). The fog banks (render/
 * weatherZones.js), the dust off the ground (sim/groundDust.js, render/groundDust.js's textures) and the
 * air grid's smoke, steam and flames (render/volume.js's textures, the 'volumetric' smoke) were three
 * marches of their own: a full-screen pass for the banks, 22–48 depth-tested slices for the dust, a
 * second render of the whole scene for the smoke. None saw the others (dust in front of smoke drawn
 * behind it, a lamp's beam in a fog bank not lit) and each cost its own pass.
 *
 * Now one march a pixel, after the scene (its depth), the ambient occlusion and the overlay's flames,
 * before the bloom: from the eye to what the depth holds there, over the part of the ray any of the
 * media is in (the hull of their boxes), at the tier's steps (`mediaSteps`). At each step the three
 * densities are summed (they intersect: a dust plume through a smoke column, both through a bank), the
 * light scattered toward the eye is
 *   - the sun's, through the sun's shadow map (a plume in the shade of a wall is dark) and the media's
 *     own shadow towards the sun (the dust's marched on the CPU, the smoke's two taps),
 *     forward-scattered (Henyey–Greenstein) for the dust;
 *   - the sky's;
 *   - the light rig's spot lights (up to 4: render/lightRig.js), each in its cone, falling off with its
 *     distance: a torch's or a headlight's beam seen in the fog, the dust, the smoke;
 *   - the fire's own light (render/view.js fireLight) in the smoke over it;
 * and the flames in the air grid emit (their gain the flames': the DY rule).
 * The banks keep their look (they lay the scene's fog colour over what is behind, as before).
 *
 * Clouds stay their own pass (render/clouds.js): their layer is kilometres up and 8–16 km across,
 * marched at a fraction of the frame's resolution and blended over frames; a step length that suits
 * them would step over a dust plume and the near media's would need thousands of steps for them. They
 * are drawn behind everything (the sky), so the near media are in front of them anyway.
 */

/** The most steps along a ray (render/quality.js `mediaSteps` by tier). */
export const MEDIA_STEPS_MAX = 96;

const FRAG = /* glsl */ `
precision highp sampler3D;
#include <packing>
uniform sampler2D tDiffuse;
uniform highp sampler2D tDepth;
uniform highp sampler2D tGround;
uniform mat4 uProjInv, uViewInv, uRootInv;
uniform vec3 uCamL, uCol;
// the fog banks (as render/weatherZones.js had them)
uniform vec4 uZ[${GROUND_FOG_ZONES}];
uniform vec4 uZ2[${GROUND_FOG_ZONES}];
uniform vec4 uZ3[${GROUND_FOG_ZONES}];
// a bank the sun's shafts show in (a cenote's humid air, PLAN3 EZ: sim/cenote.js): the level it lies on (the pool's:
// not the floor under the water), how strong the shafts are (0: a bank as the others), the rim's height and the
// opening's radius: the sun's light is in it only where its ray comes down through the opening
uniform vec4 uZ4[${GROUND_FOG_ZONES}];
float gfSh, gfLit;
uniform vec2 uGround;
uniform int uN;
uniform float uTime, uSteps, uFar, uDensity, uBlend;
// the dust
uniform float uDustOn;
uniform sampler3D uDen;
uniform sampler3D uSunT;
uniform sampler3D uNoise;
uniform vec3 uDustMin, uDustSize;
uniform float uRhoMax, uDustK;
uniform vec2 uWind;
// the air grid's smoke and flames
uniform float uSmokeOn;
uniform sampler3D tMedium;
uniform sampler3D tGlow;
uniform vec3 uSmokeSize;
uniform float uSigmaMax, uSmokeDensity, uCell, uFlameGain;
// the sand's haze in a strong wind (render/sand.js SandHaze's field: r its density, g + b the ground)
uniform float uHazeOn;
uniform sampler2D uHazeTex;
uniform vec4 uHazeBox;   // the texture's x0, z0, x1, z1
uniform vec3 uHazeMin, uHazeMax;
uniform vec2 uHazeDir;
uniform float uHazeU, uHazeHs, uHazeTop, uHazeStorm;
uniform vec3 uHazeCol;
// (the ray's slant through the sheet, |rd.y|: set once a pixel in main; hazeAt's extinction × it, FEAT-344)
float gHazeSlant;
// the light
uniform vec3 uSunDir, uSunCol, uSkyCol;
uniform float uShadowOn;
uniform sampler2DShadow uShadow;
uniform mat4 uShadowM;
uniform int uSpotN;
uniform vec4 uSpotP[4];  // position, range
uniform vec4 uSpotD[4];  // direction, cos(outer)
uniform vec4 uSpotC[4];  // colour × intensity, cos(inner)
uniform vec3 uFireP, uFireC;
varying vec2 vUv;

float gfH(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float gfN(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(gfH(i), gfH(i + vec3(1.0, 0.0, 0.0)), f.x), mix(gfH(i + vec3(0.0, 1.0, 0.0)), gfH(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
             mix(mix(gfH(i + vec3(0.0, 0.0, 1.0)), gfH(i + vec3(1.0, 0.0, 1.0)), f.x), mix(gfH(i + vec3(0.0, 1.0, 1.0)), gfH(i + vec3(1.0)), f.x), f.y), f.z);
}
float gfW(int k, vec2 p) {
  vec2 d = p - uZ[k].xy;
  vec2 uv = vec2(dot(d, uZ[k].zw), dot(d, vec2(-uZ[k].w, uZ[k].z)));
  float r = length(uv / uZ2[k].xy);
  float e = uZ2[k].z;
  float t = clamp((r - (1.0 - e)) / e, 0.0, 1.0);
  return 1.0 - t * t * (3.0 - 2.0 * t);
}
// the ray's span [t0, t1] through a box (none: t1 < t0)
vec2 boxSpan(vec3 ro, vec3 rd, vec3 bmin, vec3 bmax) {
  vec3 inv = 1.0 / rd;
  vec3 a = (bmin - ro) * inv, b = (bmax - ro) * inv;
  vec3 lo = min(a, b), hi = max(a, b);
  return vec2(max(max(lo.x, lo.y), max(lo.z, 0.0)), min(min(hi.x, hi.y), hi.z));
}
// the fog bank's span (its outline's circle, under its top)
vec2 zoneSpan(int k, vec3 ro, vec3 rd, float L) {
  float top = uZ3[k].z + uZ3[k].x;
  float t0 = 0.0, t1 = L;
  if (abs(rd.y) > 1e-5) {
    float tt = (top - ro.y) / rd.y;
    if (rd.y > 0.0) t1 = min(t1, tt); else t0 = max(t0, tt);
  } else if (ro.y > top) return vec2(1.0, 0.0);
  vec2 oc = ro.xz - uZ[k].xy;
  float R = max(uZ2[k].x, uZ2[k].y);
  float a = dot(rd.xz, rd.xz);
  if (a > 1e-8) {
    float b = dot(oc, rd.xz), cc = dot(oc, oc) - R * R;
    float disc = b * b - a * cc;
    if (disc <= 0.0) return vec2(1.0, 0.0);
    float sq = sqrt(disc);
    t0 = max(t0, (-b - sq) / a);
    t1 = min(t1, (-b + sq) / a);
  } else if (dot(oc, oc) > R * R) return vec2(1.0, 0.0);
  return vec2(t0, t1);
}
float fogAt(vec3 p) {
  float s = 0.0;
  gfSh = 0.0;
  gfLit = 0.0;
  for (int k = 0; k < ${GROUND_FOG_ZONES}; k++) {
    if (k >= uN) break;
    float top0 = uZ3[k].x, H = uZ3[k].y;
    float w = gfW(k, p.xz);
    if (w <= 0.0) continue;
    float g = texture2D(tGround, p.xz * uGround).r;
    bool shaft = uZ4[k].w > 0.0;
    if (shaft) g = max(g, uZ4[k].x);
    float hab = p.y - g;
    float h = exp(-max(hab, 0.0) / H) * (1.0 - smoothstep(top0 * 0.5, top0, hab));
    vec3 q = p * (shaft ? vec3(0.35, 0.5, 0.35) : vec3(0.08, 0.2, 0.08)) + vec3(uTime * 0.03, uTime * 0.004, uTime * 0.017);
    float n = gfN(q);
    float sk = uZ2[k].w * uDensity * w * h * (0.3 + 1.4 * n * n);
    if (shaft) {
      sk *= 1.6;
      // (in the water under it: the same rays, fainter, in what little it scatters)
      if (p.y < uZ4[k].x) sk = uZ2[k].w * uDensity * w * 0.22;
      float lit = p.y >= uZ4[k].z ? 1.0 : 0.0;
      if (uSunDir.y > 0.02 && p.y < uZ4[k].z) {
        vec3 r = p + uSunDir * ((uZ4[k].z - p.y) / uSunDir.y);
        lit = 1.0 - smoothstep(uZ4[k].w - 0.4, uZ4[k].w + 0.1, distance(r.xz, uZ[k].xy));
        // (broken into shafts by what grows at the rim: the same along a ray, drifting slowly)
        lit *= 0.15 + 1.9 * smoothstep(0.38, 0.78, gfN(vec3(r.xz * 1.5, uTime * 0.05)));
      }
      gfSh += sk;
      gfLit += sk * lit * uZ4[k].y;
    }
    s += sk;
  }
  return s;
}
float sunShadow(vec3 p) {
  if (uShadowOn < 0.5) return 1.0;
  vec4 sc = uShadowM * vec4(p, 1.0);
  sc.xyz /= sc.w;
  if (sc.x <= 0.0 || sc.y <= 0.0 || sc.x >= 1.0 || sc.y >= 1.0 || sc.z >= 1.0) return 1.0;
  return texture(uShadow, vec3(sc.xy, sc.z - 0.002));
}
vec3 spots(vec3 p) {
  vec3 L = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    if (i >= uSpotN) break;
    vec3 v = p - uSpotP[i].xyz;
    float d2 = dot(v, v);
    float R = uSpotP[i].w;
    if (R > 0.0 && d2 > R * R) continue;
    float c = dot(v * inversesqrt(max(d2, 1e-6)), uSpotD[i].xyz);
    if (c <= uSpotD[i].w) continue;
    float cone = smoothstep(uSpotD[i].w, uSpotC[i].w, c);
    float fall = R > 0.0 ? pow(clamp(1.0 - pow(d2 / (R * R), 2.0), 0.0, 1.0), 2.0) : 1.0;
    L += uSpotC[i].rgb * cone * fall / max(d2, 1.0);
  }
  return L * 0.0796; // (1/4π: an even phase)
}
// the haze's extinction at p (as its layers had it: streaks along the wind, gusts, thinning with height). × the ray's
// slant (FEAT-344): the sheet is a hand high and its density was tuned on its layers, which a ray crosses once each
// whatever its slant (their opacity the sheet's depth straight through); marched as a volume along a grazing look it
// took that depth / sin of the look's angle (×10..15 over a beach seen from a few metres up) and drew a flat opaque
// slab over the sand and the land behind it, dithered where the march's few steps caught its edge
float hazeAt(vec3 p) {
  vec2 uv = (p.xz - uHazeBox.xy) / (uHazeBox.zw - uHazeBox.xy);
  if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return 0.0;
  vec4 t = texture2D(uHazeTex, uv);
  float hab = p.y - (t.b + t.g);
  if (t.r < 0.004 || hab < 0.0 || hab > uHazeTop) return 0.0;
  vec2 dir = uHazeDir, side = vec2(-dir.y, dir.x);
  float along = dot(p.xz, dir) - uTime * uHazeU * (0.35 + 0.4 * min(1.0, hab / 0.3));
  float across = dot(p.xz, side);
  vec3 q1 = vec3(along * 0.35, across * 2.2 + 0.3 * sin(along * 0.2), 0.0), q2 = vec3(along * 1.1, across * 6.0, 0.0), q3 = vec3(along * 3.0, across * 15.0, 0.0);
  float st = gfN(q1) * 0.55 + gfN(q2) * 0.3 + gfN(q3) * 0.15;
  float streak = mix(smoothstep(0.32, 0.8, st), smoothstep(0.1, 0.9, st), uHazeStorm);
  float gust = 0.6 + 0.8 * gfN(vec3(along * 0.06, across * 0.1, 0.0));
  float dist = distance(uCamL, p);
  float near = smoothstep(0.4, 2.0, dist) * (1.0 - smoothstep(45.0, 70.0, dist));
  return t.r * exp(-hab / uHazeHs) * streak * gust * mix(18.0, 12.0, uHazeStorm) * near * gHazeSlant;
}
// one step of the march at p, dt long: the media's extinction summed, their light scattered toward the eye
void stepAt(vec3 p, float dt, float hg, inout vec3 Ls, inout float T) {
  float sF = uN > 0 ? fogAt(p) : 0.0;
  float sH = uHazeOn > 0.5 ? hazeAt(p) : 0.0;
  float sD = 0.0, sS = 0.0;
  vec3 cD = vec3(0.0), cS = vec3(0.0), emit = vec3(0.0);
  float TsD = 1.0;
  if (uDustOn > 0.5) {
    vec3 uvw = (p - uDustMin) / uDustSize;
    if (all(greaterThanEqual(uvw, vec3(0.0))) && all(lessThanEqual(uvw, vec3(1.0)))) {
      vec4 a = texture(uDen, uvw);
      float rho = a.a * a.a * uRhoMax;
      if (rho > 2e-6) {
        // wisps: eroded by a noise drifting with the wind, boiling up slowly (as the slices had it)
        vec3 q = p * 1.6 - vec3(uWind.x, 0.0, uWind.y) * uTime * 0.9 - vec3(0.0, uTime * 0.25, 0.0);
        float n = texture(uNoise, q * 0.15625).r * 0.7 + texture(uNoise, q * 0.47 + 0.31).r * 0.3;
        rho *= mix(0.35, 1.45, smoothstep(0.2, 0.8, n));
        vec3 e3 = min(uvw, 1.0 - uvw) * uDustSize;
        rho *= smoothstep(0.0, 3.0, min(min(e3.x, e3.z), e3.y + 3.0));
        sD = uDustK * rho;
        cD = a.rgb;
        TsD = texture(uSunT, uvw).r;
      }
    }
  }
  if (uSmokeOn > 0.5) {
    vec3 uvw = p / uSmokeSize;
    if (all(greaterThanEqual(uvw, vec3(0.0))) && all(lessThanEqual(uvw, vec3(1.0)))) {
      vec4 m = texture(tMedium, uvw);
      vec2 gl = texture(tGlow, uvw).rg;
      float fl = gl.r;
      sS = m.a * m.a * uSigmaMax * uSmokeDensity * (1.0 - 0.85 * fl);
      cS = m.rgb;
      // flames and hot gas glow (their gain the flames': the DY rule)
      emit = mix(vec3(1.0, 0.28, 0.03), vec3(1.0, 0.78, 0.35), fl) * (fl * fl) * uFlameGain / uCell
           + vec3(0.9, 0.25, 0.04) * gl.g * 0.06 / uCell;
      if (sS > 1e-4) {
        float s1 = texture(tMedium, (p + uSunDir * uCell * 1.5) / uSmokeSize).a, s2 = texture(tMedium, (p + uSunDir * uCell * 4.0) / uSmokeSize).a;
        TsD = min(TsD, exp(-(s1 * s1 + s2 * s2) * uSigmaMax * uSmokeDensity * uCell * 2.0));
        cS *= 1.0 + vec3(1.0, 0.45, 0.15) * gl.g * 3.0;
      }
    }
  }
  float sig = sF + sD + sS + sH;
  if (sig > 1e-5) {
    float a = 1.0 - exp(-sig * dt);
    float sun = sunShadow(p);
    vec3 lamps = spots(p);
    vec3 tf = uFireP - p;
    vec3 fire = uFireC / (1.0 + dot(tf, tf)) * 0.0796;
    // what each throws toward the eye, weighted by its share of the extinction here
    vec3 lF = uCol + lamps;
    // (a shaft's mist: dim in the shade of the rock, the sun's light in it where its rays come down, thrown forward)
    if (gfSh > 0.0) lF = mix(lF, uCol * 0.16 + uSkyCol * 0.1 + lamps + uSunCol * (gfLit / gfSh) * sun * (0.45 + 0.18 * min(hg, 6.0)), gfSh / max(sF, 1e-6));
    vec3 lD = cD * (uSunCol * TsD * sun * (0.22 + 0.12 * min(hg, 5.0)) + uSkyCol * 0.75 + lamps + fire);
    vec3 lS = cS * (uSkyCol * 0.6 + uSunCol * TsD * sun * 0.32 + lamps + fire); // (a matt thing's: E / π)
    Ls += T * a * (sF * lF + sD * lD + sS * lS + sH * uHazeCol) / sig;
    T *= 1.0 - a;
  }
  Ls += T * emit * dt;
}
void main() {
  vec4 c = texture2D(tDiffuse, vUv);
  float d = texture2D(tDepth, vUv).x;
  vec4 vp = uProjInv * vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  vp /= vp.w;
  vec3 lp = (uRootInv * (uViewInv * vec4(vp.xyz, 1.0))).xyz;
  vec3 ro = uCamL;
  vec3 rd = lp - ro;
  float L = length(rd);
  rd /= max(L, 1e-4);
  if (d >= 0.999999) L = uFar;
  gHazeSlant = abs(rd.y);
  // the media's spans along the ray: the banks' hull, the dust's box, the smoke's box; merged where
  // they overlap, marched in order, the steps shared by their lengths (a dust plume near is not
  // stepped over for a bank 300 m long behind it)
  vec2 iv[4];
  int nI = 0;
  float f0 = 1e9, f1 = -1e9;
  for (int k = 0; k < ${GROUND_FOG_ZONES}; k++) {
    if (k >= uN) break;
    vec2 s = zoneSpan(k, ro, rd, L);
    if (s.y > s.x) { f0 = min(f0, s.x); f1 = max(f1, s.y); }
  }
  if (f1 > f0) iv[nI++] = vec2(f0, f1);
  if (uDustOn > 0.5) { vec2 s = boxSpan(ro, rd, uDustMin, uDustMin + uDustSize); if (s.y > s.x) iv[nI++] = s; }
  if (uSmokeOn > 0.5) { vec2 s = boxSpan(ro, rd, vec3(0.0), uSmokeSize); if (s.y > s.x) iv[nI++] = s; }
  if (uHazeOn > 0.5) { vec2 s = boxSpan(ro, rd, uHazeMin, uHazeMax); if (s.y > s.x) iv[nI++] = s; }
  // clipped to the eye and the scene; sorted by start; merged
  for (int i = 0; i < 4; i++) if (i < nI) iv[i] = vec2(max(iv[i].x, 0.0), min(iv[i].y, L));
  for (int i = 0; i < 3; i++) for (int j = 0; j < 3; j++) if (j + 1 < nI && iv[j + 1].x < iv[j].x) { vec2 t = iv[j]; iv[j] = iv[j + 1]; iv[j + 1] = t; }
  int nM = 0;
  vec2 M[4];
  for (int i = 0; i < 4; i++) {
    if (i >= nI) break;
    if (iv[i].y <= iv[i].x) continue;
    if (nM > 0 && iv[i].x <= M[nM - 1].y) M[nM - 1].y = max(M[nM - 1].y, iv[i].y);
    else M[nM++] = iv[i];
  }
  float sq = 0.0;
  for (int i = 0; i < 4; i++) if (i < nM) sq += sqrt(M[i].y - M[i].x);
  vec3 Ls = vec3(0.0);
  float T = 1.0;
  float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float mu = dot(rd, uSunDir);
  float g = 0.6;
  float hg = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * mu, 1.5);
  for (int k = 0; k < 4; k++) {
    if (k >= nM || T < 0.01) break;
    float len = M[k].y - M[k].x;
    float n = clamp(floor(uSteps * sqrt(len) / max(sq, 1e-4) + 0.5), 4.0, uSteps);
    float dt = len / n;
    for (int i = 0; i < ${MEDIA_STEPS_MAX}; i++) {
      if (float(i) >= n || T < 0.01) break;
      stepAt(ro + rd * (M[k].x + (float(i) + jit) * dt), dt, hg, Ls, T);
    }
  }
  gl_FragColor = uBlend > 0.5 ? vec4(Ls, 1.0 - T) : vec4(c.rgb * T + Ls, c.a);
}`;


/**
 * The pass (render/post.js: where the fog banks' was; `post.groundFog` still names it). Its uniforms
 * hold the fog banks' as before (render/weatherZones.js FogBankRenderer.updatePass writes them); the
 * dust's and the smoke's are set by setDust(r) and setSmoke(v), the light by setLight(view).
 */
export class MediaPass extends Pass {
  constructor() {
    super();
    const v4 = (x = 0, y = 0, z = 0, w = 0) => new THREE.Vector4(x, y, z, w);
    this.uniforms = {
      tDiffuse: { value: null },
      tDepth: { value: null },
      tGround: { value: null },
      uProjInv: { value: new THREE.Matrix4() },
      uViewInv: { value: new THREE.Matrix4() },
      uRootInv: { value: new THREE.Matrix4() },
      uCamL: { value: new THREE.Vector3() },
      uCol: { value: new THREE.Color(0.7, 0.72, 0.75) },
      uZ: { value: Array.from({ length: GROUND_FOG_ZONES }, () => v4()) },
      uZ2: { value: Array.from({ length: GROUND_FOG_ZONES }, () => v4(1, 1, 0.5, 0)) },
      uZ3: { value: Array.from({ length: GROUND_FOG_ZONES }, () => v4(1, 1, 0, 0)) },
      uZ4: { value: Array.from({ length: GROUND_FOG_ZONES }, () => v4(0, 0, 0, 0)) },
      uGround: { value: new THREE.Vector2(1, 1) },
      uN: { value: 0 },
      uTime: { value: 0 },
      uSteps: { value: 24 },
      uFar: { value: 400 },
      uDensity: { value: GROUND_FOG_DENSITY },
      uBlend: { value: 0 },
      uDustOn: { value: 0 },
      uDen: { value: null },
      uSunT: { value: null },
      uNoise: { value: null },
      uDustMin: { value: new THREE.Vector3() },
      uDustSize: { value: new THREE.Vector3(1, 1, 1) },
      uRhoMax: { value: 0.004 },
      uDustK: { value: 600 },
      uWind: { value: new THREE.Vector2() },
      uSmokeOn: { value: 0 },
      tMedium: { value: null },
      tGlow: { value: null },
      uSmokeSize: { value: new THREE.Vector3(1, 1, 1) },
      uSigmaMax: { value: 80 },
      uSmokeDensity: { value: 1 },
      uCell: { value: 0.1 },
      uFlameGain: { value: 0.05 },
      uHazeOn: { value: 0 },
      uHazeTex: { value: null },
      uHazeBox: { value: new THREE.Vector4(0, 0, 1, 1) },
      uHazeMin: { value: new THREE.Vector3() },
      uHazeMax: { value: new THREE.Vector3(1, 1, 1) },
      uHazeDir: { value: new THREE.Vector2(1, 0) },
      uHazeU: { value: 0 },
      uHazeHs: { value: 0.3 },
      uHazeTop: { value: 1 },
      uHazeStorm: { value: 0 },
      uHazeCol: { value: new THREE.Color(0.8, 0.7, 0.52) },
      uSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.3).normalize() },
      uSunCol: { value: new THREE.Color(2, 1.9, 1.7) },
      uSkyCol: { value: new THREE.Color(0.5, 0.55, 0.6) },
      uShadowOn: { value: 0 },
      uShadow: { value: null },
      uShadowM: { value: new THREE.Matrix4() },
      uSpotN: { value: 0 },
      uSpotP: { value: Array.from({ length: 4 }, () => v4()) },
      uSpotD: { value: Array.from({ length: 4 }, () => v4(0, -1, 0, 0.9)) },
      uSpotC: { value: Array.from({ length: 4 }, () => v4(0, 0, 0, 0.95)) },
      uFireP: { value: new THREE.Vector3(0, -1e4, 0) },
      uFireC: { value: new THREE.Color(0, 0, 0) },
    };
    this.quad = new FullScreenQuad(
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: FRAG,
        depthTest: false,
        depthWrite: false,
        transparent: true,
      }),
    );
    this.enabled = false;
    this.fogOn = false; // (the banks: render/weatherZones.js updatePass sets `enabled`; kept here)
    this.dustOn = false;
    this.smokeOn = false;
    this.hazeOn = false;
    this.depthOf = null; // () => the scene's depth texture this frame, if not the read buffer's (render/post.js)
    this.stats = { fog: false, dust: false, smoke: false, spots: 0, steps: 0 };
  }

  /** The tier's steps (render/quality.js `mediaSteps`). */
  setSteps(n) {
    this.uniforms.uSteps.value = this.stats.steps = Math.max(4, Math.min(MEDIA_STEPS_MAX, n | 0));
  }

  /** The dust's volume (render/groundDust.js, its textures uploaded this frame), or null. */
  setDust(r) {
    const U = this.uniforms, D = r?.world?.groundDust;
    const on = !!(r && D?.rho && !D.empty && r.den && r.uniforms.uDen.value);
    this.dustOn = on;
    U.uDustOn.value = on ? 1 : 0;
    if (!on) return;
    const R = r.uniforms;
    U.uDen.value = R.uDen.value;
    U.uSunT.value = R.uSunT.value;
    U.uNoise.value = R.uNoise.value;
    U.uDustMin.value.copy(R.uBoxMin.value);
    U.uDustSize.value.copy(R.uBoxSize.value);
    U.uRhoMax.value = R.uRhoMax.value;
    U.uDustK.value = R.uK.value;
    U.uWind.value.copy(R.uWind.value);
  }

  /** The sand's haze (render/sand.js SandHaze, its field this frame), or null. */
  setHaze(h) {
    const U = this.uniforms;
    this.hazeOn = !!(h?.mesh && h.on && h.tex && h.yRange);
    U.uHazeOn.value = this.hazeOn ? 1 : 0;
    if (!this.hazeOn) return;
    const H = h.uniforms;
    U.uHazeTex.value = h.tex;
    U.uHazeBox.value.copy(H.uHazeBox.value);
    U.uHazeMin.value.set(h.box[0], h.yRange[0], h.box[1]);
    U.uHazeMax.value.set(h.box[2], h.yRange[1] + H.uHazeTop.value, h.box[3]);
    U.uHazeDir.value.copy(H.uHazeDir.value);
    U.uHazeU.value = H.uHazeU.value;
    U.uHazeHs.value = H.uHazeHs.value;
    U.uHazeTop.value = H.uHazeTop.value;
    U.uHazeStorm.value = H.uHazeStorm.value;
    U.uHazeCol.value.copy(H.uHazeColor.value).multiply(H.uHazeLight.value);
  }

  /** The air grid's smoke, steam and flames (render/volume.js, uploaded this frame), or null. */
  setSmoke(v) {
    const U = this.uniforms;
    this.smokeOn = !!(v?.medium && v.world);
    U.uSmokeOn.value = this.smokeOn ? 1 : 0;
    if (!this.smokeOn) return;
    const Q = v.quad.material.uniforms;
    U.tMedium.value = v.medium;
    U.tGlow.value = v.glow;
    U.uSmokeSize.value.copy(Q.uSize.value);
    U.uCell.value = Q.uCell.value;
    U.uSigmaMax.value = Q.uSigmaMax.value;
    U.uSmokeDensity.value = v.density;
    U.uFlameGain.value = v.flameGain * (v.adapt ?? 1);
  }

  /**
   * The light: the sun (towards it; its colour × intensity, its shadow map where it draws one), the sky,
   * the light rig's spot lights (the brightest 4 lit this frame), the fire's light.
   */
  setLight({ camera, root, sun, sunDir, sunCol, skyCol, rig, fire, fogColor, time }) {
    const U = this.uniforms;
    if (camera) {
      U.uProjInv.value.copy(camera.projectionMatrixInverse);
      U.uViewInv.value.copy(camera.matrixWorld);
      U.uRootInv.value.copy(root?.matrixWorld ?? new THREE.Matrix4()).invert();
      U.uCamL.value.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(U.uRootInv.value);
      U.uFar.value = Math.min(camera.far, 600);
    }
    if (time != null) U.uTime.value = time;
    if (sunDir) U.uSunDir.value.copy(sunDir).normalize();
    if (sunCol) U.uSunCol.value.copy(sunCol);
    if (skyCol) U.uSkyCol.value.copy(skyCol);
    if (fogColor) U.uCol.value.copy(fogColor);
    const map = sun?.castShadow && sun.shadow?.map?.depthTexture;
    U.uShadowOn.value = map && sun.shadow.intensity !== 0 ? 1 : 0;
    if (map) {
      U.uShadow.value = map;
      U.uShadowM.value.copy(sun.shadow.matrix).multiply(root?.matrixWorld ?? new THREE.Matrix4());
    }
    // the rig's spot lights lit this frame (render/lightRig.js), the brightest four
    let n = 0;
    const lit = (this._lit ??= []);
    lit.length = 0;
    for (const s of rig?.spot ?? []) if (s.l.visible !== false && s.l.intensity > 0) lit.push(s.l);
    lit.sort((a, b) => b.intensity - a.intensity);
    const inv = U.uRootInv.value, P = (this._p ??= new THREE.Vector3()), T = (this._t ??= new THREE.Vector3());
    for (const l of lit) {
      if (n >= 4) break;
      l.getWorldPosition(P).applyMatrix4(inv);
      l.target.getWorldPosition(T).applyMatrix4(inv);
      T.sub(P).normalize();
      const co = Math.cos(l.angle), ci = Math.cos(l.angle * (1 - (l.penumbra ?? 0)));
      U.uSpotP.value[n].set(P.x, P.y, P.z, l.distance || 0);
      U.uSpotD.value[n].set(T.x, T.y, T.z, co);
      U.uSpotC.value[n].set(l.color.r * l.intensity, l.color.g * l.intensity, l.color.b * l.intensity, Math.max(ci, co + 1e-3));
      n++;
    }
    U.uSpotN.value = n;
    if (fire) {
      U.uFireP.value.copy(fire.pos);
      U.uFireC.value.copy(fire.color);
    }
    this.stats.spots = n;
  }

  /** On while any of the media is there. */
  refresh() {
    this.enabled = !!(this.fogOn || this.dustOn || this.smokeOn || this.hazeOn);
    if (!this.fogOn) this.uniforms.uN.value = 0;
    this.stats.fog = this.fogOn;
    this.stats.dust = this.dustOn;
    this.stats.smoke = this.smokeOn;
    this.stats.haze = this.hazeOn;
    return this.enabled;
  }

  render(renderer, writeBuffer, readBuffer) {
    // the scene's depth: the read buffer's own (no ambient occlusion: the frame read, the media over
    // it written to the other buffer), or the other buffer's (after the ambient occlusion, which
    // swapped them): then added over the read buffer (premultiplied: the light scattered, the
    // transmittance its alpha), as the other is the one its depth is in
    const depth = this.depthOf?.() ?? readBuffer.depthTexture;
    const over = depth !== readBuffer.depthTexture && !this.renderToScreen;
    const m = this.quad.material;
    this.uniforms.tDiffuse.value = over ? null : readBuffer.texture;
    this.uniforms.tDepth.value = depth;
    this.uniforms.uBlend.value = over ? 1 : 0;
    if (over) {
      m.blending = THREE.CustomBlending;
      m.blendSrc = THREE.OneFactor;
      m.blendDst = THREE.OneMinusSrcAlphaFactor;
    } else m.blending = THREE.NoBlending;
    this.needsSwap = !over;
    renderer.setRenderTarget(over ? readBuffer : this.renderToScreen ? null : writeBuffer);
    const auto = renderer.autoClear;
    renderer.autoClear = !over;
    this.quad.render(renderer);
    renderer.autoClear = auto;
  }

  dispose() {
    this.quad.material.dispose();
    this.quad.dispose();
  }
}
