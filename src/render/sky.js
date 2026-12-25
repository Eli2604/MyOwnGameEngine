import * as THREE from 'three';
import { alwaysDrawn } from './culling.js';
import { SKY_CLOUDS_GLSL, CLOUD_UNIFORMS, CLOUD_SKY_UNIFORMS } from './clouds.js';
import { cloudDensity } from '../sim/clouds.js';
import { NightSky } from './nightSky.js';
import { horizontal as horizontalOf, direction as directionOf } from '../sim/sky.js';
import { SKY_RULES, airOf, bakeTransmittance, bakeMulti, SkyViewBaker, skyViewHorizon, aerialExtinction } from './atmosphere.js';
import { setAerial } from './aerialPerspective.js';

/**
 * The sky over an outdoor scene by the time of day (sim/sky.js): a dome shaded from the
 * horizon to the zenith (day blue; the golden hour; the sunset's orange and red round the sun;
 * the civil and nautical twilight; the dark blue night), the sun's disc and glow, the stars
 * coming out as it darkens, and the moon: a disc lit on the side the sun is (its phase, from
 * where the two really stand), orange and larger low down, greyed and turned copper-red in the
 * Earth's shadow. The night sky's stars, planets, meteors and aurora: render/nightSky.js; the Milky
 * Way and an eclipsed sun (the moon's disc over it, the corona, the sunset all round) in the dome.
 *
 * The physical sky (FEAT-345, AAA A13): Hillaire's LUTs (render/atmosphere.js: transmittance and multi-scattering baked
 * when the air's haze changes, the sky-view when the sun has moved, a few rows a frame) drawn into the keyed dome by
 * day (its brightness matched to the keyed sky's, the keyed twilight and night kept, less of it under cloud); the same
 * sky's colour by direction handed to every material's fog as the aerial perspective (render/aerialPerspective.js).
 * The tier's: TIER_SECTIONS.skyLut (src/files/rules/sky.json tiers; lowest: the keyed sky only).
 */
const DOME = SKY_RULES.dome;
const lum3 = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const smooth01 = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// the sky by the sun's elevation (°): [elevation, zenith, horizon, glow round the sun, glow strength]
const KEYS = [
  [-18, 0x03050c, 0x0a0f1e, 0x000000, 0],
  // (the last of the twilight is a deep blue: the mauve belongs to the sun just under the horizon.
  // With a purple glow here a summer's night, the sun never 18° under, was a mauve one)
  [-10, 0x0a1230, 0x18244a, 0x18244e, 0.25],
  [-5, 0x1f2f62, 0x6a5a7c, 0xb0506a, 0.6],
  [-1, 0x3a5488, 0xc8805a, 0xff6a30, 1],
  [3, 0x52749e, 0xe0a070, 0xff8a40, 0.9],
  [10, 0x6a95c6, 0xbcc8d0, 0xffd29a, 0.45],
  [25, 0x6f9fd2, 0x8fb7dc, 0xfff0d0, 0.25],
];
const C = KEYS.map(([e, z, h, g, k]) => [e, new THREE.Color(z), new THREE.Color(h), new THREE.Color(g), k]);

/** The sky's colours with the sun at an elevation (°): zenith, horizon, glow, glowK (into `out`). */
export function skyColors(el, out = { zenith: new THREE.Color(), horizon: new THREE.Color(), glow: new THREE.Color(), glowK: 0 }) {
  let i = 0;
  while (i < C.length - 2 && el > C[i + 1][0]) i++;
  const a = C[i];
  const b = C[i + 1];
  const t = Math.max(0, Math.min(1, (el - a[0]) / (b[0] - a[0])));
  out.zenith.copy(a[1]).lerp(b[1], t);
  out.horizon.copy(a[2]).lerp(b[2], t);
  out.glow.copy(a[3]).lerp(b[3], t);
  out.glowK = a[4] + (b[4] - a[4]) * t;
  return out;
}

/** The sunlight's colour by its elevation (°): white high up, golden low, orange-red at the horizon. */
export function sunColor(el, out = new THREE.Color()) {
  const hi = new THREE.Color(0xfff2dd);
  if (el >= 20) return out.copy(hi);
  if (el >= 6) return out.set(0xffd9a8).lerp(hi, (el - 6) / 14);
  return out.set(0xff8040).lerp(new THREE.Color(0xffd9a8), Math.max(0, el) / 6);
}

const domeVert = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww; // on the far plane
}`;
const domeFrag = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uGlow;
uniform float uGlowK;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform float uSunDisc;
uniform float uFlash;
uniform vec4 uUnder;
uniform mat3 uGal;      // the scene → galactic coordinates (sim/nightSky.js galacticMatrix)
uniform float uMilky;   // the Milky Way's strength (0: not seen)
uniform int uMilkyOct;  // its noise's octaves (the tier's)
uniform float uSunR;    // the drawn sun's radius (rad)
uniform vec4 uEcl;      // an eclipse: the sun's and the moon's real radii (rad), the corona 0..1, the horizon's glow 0..1
uniform vec3 uEclMoon;  // the moon's direction then
uniform sampler2D uSkyLut; // the sky-view LUT (render/atmosphere.js): the physical sky by day
uniform vec4 uSkyLutK;  // its share, its gain, the horizon's zenith angle and β at the eye (its mapping)
uniform vec2 uSkyLutSun; // the sun's horizontal direction (x, z): the LUT's azimuth 0
uniform float uSkyLutPeak; // its brightest (luminance): the keyed sky's brightest × the rules' peak
varying vec3 vDir;
${SKY_CLOUDS_GLSL}
float mwHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float mwNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(mwHash(i), mwHash(i + vec3(1, 0, 0)), f.x), mix(mwHash(i + vec3(0, 1, 0)), mwHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(mwHash(i + vec3(0, 0, 1)), mwHash(i + vec3(1, 0, 1)), f.x), mix(mwHash(i + vec3(0, 1, 1)), mwHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
// the Milky Way along d: a band along the galactic equator, wider and brighter toward the middle
// (Sagittarius, its bulge) and in Cygnus, mottled with star clouds, cut by the dust lanes (the
// Great Rift from Cygnus to Sagittarius, north of the plane). (Procedural: the galactic frame from
// the date and the place, the look from the band's known shape.)
vec3 milkyWay(vec3 d) {
  vec3 g = uGal * d;
  float b = asin(clamp(g.z, -1.0, 1.0));
  float l = atan(g.y, g.x);
  float cl = cos(l);
  float w = 0.09 + 0.05 * (0.5 + 0.5 * cl);
  float band = exp(-b * b / (w * w));
  float bulge = exp(-l * l / 0.12 - b * b / 0.026);
  float bright = 0.45 + 0.55 * (0.5 + 0.5 * cl) + 0.3 * exp(-pow((l - 1.35) / 0.35, 2.0));
  float n = 0.5, dust = 0.5;
  if (uMilkyOct > 0) n = mwNoise(g * 17.0);
  if (uMilkyOct > 1) n = n * 0.55 + 0.45 * mwNoise(g * 43.0);
  if (uMilkyOct > 0) dust = mwNoise(g * 26.0 + 3.1);
  if (uMilkyOct > 2) dust = dust * 0.65 + 0.35 * mwNoise(g * 70.0);
  float m = band * bright * (0.45 + 0.8 * n) + bulge * (0.7 + 0.5 * n);
  float rift = exp(-pow((b - 0.03 - 0.02 * sin(l * 3.0)) / 0.025, 2.0)) * smoothstep(1.3, 0.5, abs(l - 0.35));
  m *= 1.0 - 0.8 * rift * smoothstep(0.25, 0.65, dust) - 0.35 * band * smoothstep(0.55, 0.85, dust);
  return mix(vec3(0.62, 0.68, 0.85), vec3(0.95, 0.82, 0.62), bulge) * max(m, 0.0);
}
vec3 skyLut(vec3 d) {
  float zh = uSkyLutK.z, beta = uSkyLutK.w;
  float z = acos(clamp(d.y, -1.0, 1.0));
  float v = z <= zh ? (1.0 - sqrt(max(0.0, 1.0 - z / zh))) * 0.5 : sqrt(clamp((z - zh) / beta, 0.0, 1.0)) * 0.5 + 0.5;
  float u = sqrt(clamp(-dot(normalize(d.xz + 1e-5), uSkyLutSun) * 0.5 + 0.5, 0.0, 1.0));
  vec3 L = texture2D(uSkyLut, vec2(u, v)).rgb * uSkyLutK.y;
  return L * min(1.0, uSkyLutPeak / max(dot(L, vec3(0.2126, 0.7152, 0.0722)), 1e-5));
}
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = mix(uHorizon, uZenith, pow(smoothstep(0.0, 1.0, max(h, 0.0)), 0.55));
  // under the horizon (the sea's far edge, below the islands): the horizon, darkening
  col = mix(col, uHorizon * 0.7, smoothstep(0.0, -0.25, h));
  // the glow round the sun, and the band of the sunset along the horizon towards it
  float c = max(dot(d, uSunDir), 0.0);
  vec2 hd = normalize(d.xz + 1e-5);
  vec2 hs = normalize(uSunDir.xz + 1e-5);
  float side = max(dot(hd, hs), 0.0);
  float band = pow(side, 2.5) * exp(-abs(h) * 7.0);
  col = mix(col, uGlow, clamp(uGlowK * (0.75 * band + 0.6 * pow(c, 6.0)), 0.0, 0.9));
  col += uGlow * uGlowK * pow(c, 90.0) * 0.6;
  // the physical sky (Hillaire's LUT) by day, its brightness the keyed sky's: none below the horizon
  if (uSkyLutK.x > 0.0) col = mix(col, skyLut(d), uSkyLutK.x * smoothstep(-${DOME.below}, 0.0, h));
  // the Milky Way, faint, over the dark of the night (behind the clouds and the haze)
  if (uMilky > 0.0) col += milkyWay(d) * uMilky * 0.016 * smoothstep(0.0, 0.25, h);
  // the sun's disc (its limb darker); in an eclipse the moon's disc over it, drawn as much larger as
  // the sun is (their real sizes and the distance between them in the sun's radii), the corona
  vec3 sr = normalize(cross(uSunDir, abs(uSunDir.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
  vec3 su = cross(sr, uSunDir);
  vec2 q = vec2(dot(d, sr), dot(d, su)) / uSunR;
  float r = length(q);
  float cover = 0.0;
  if (uEcl.y > 0.0 && c > 0.9) {
    vec2 qm = vec2(dot(uEclMoon, sr), dot(uEclMoon, su)) / uEcl.x;
    float km = uEcl.y / uEcl.x;
    cover = smoothstep(km + 0.025, km - 0.025, length(q - qm));
  }
  float disc = c > 0.9 ? smoothstep(1.03, 0.97, r) : 0.0;
  col += uSunCol * uSunDisc * disc * (0.55 + 0.45 * sqrt(max(0.0, 1.0 - r * r))) * (1.0 - cover) * 4.0;
  if (uEcl.z > 0.0 && c > 0.9) {
    float a = atan(q.y, q.x);
    float str = 0.5 + 0.5 * (0.5 + 0.5 * sin(a * 2.0 + 1.3)) * (0.55 + 0.45 * sin(a * 9.0 + 0.7)) * (0.7 + 0.3 * sin(a * 23.0));
    float ro = max(r, 1.0);
    float cor = (2.2 * pow(ro, -7.0) + 0.6 * pow(ro, -2.6) * str) * smoothstep(0.97, 1.03, r);
    vec3 corona = vec3(0.92, 0.95, 1.0) * cor;
    // (prominences: pink at the limb here and there)
    corona += vec3(1.0, 0.22, 0.35) * smoothstep(1.09, 1.0, r) * smoothstep(0.97, 1.0, r) * pow(max(0.0, sin(a * 7.0 + 2.0) * sin(a * 13.0 + 0.5)), 3.0) * 3.0;
    col += corona * uEcl.z * (1.0 - cover);
    // the moon's black disc against it
    col = mix(col, col * 0.03, cover * uEcl.z);
  }
  // in totality a sunset all round the horizon (the sky beyond the shadow, lit)
  if (uEcl.w > 0.0) col += vec3(1.0, 0.52, 0.22) * uEcl.w * 0.09 * exp(-max(h, 0.0) * 8.0) * smoothstep(-0.06, 0.01, h);
  // the clouds it looks through (render/clouds.js)
  col = skyClouds(col, d);
  // (lightning: the sky a little lit, capped: render/lightningFlash.js)
  col = mix(col, vec3(0.72, 0.8, 1.0), uFlash);
  // under the sea (render/submarine.js cameraWater): the water's colour all round, the fog's at the
  // level of the eye, brighter up towards the surface and fading to the dark of the deep below
  if (uUnder.a > 0.0) col = mix(col, uUnder.rgb * mix(0.22, 1.3, smoothstep(-0.75, 0.4, h)), uUnder.a);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const moonVert = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv * 2.0 - 1.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const moonFrag = /* glsl */ `
uniform vec3 uLight; // the sun's direction in the disc's frame (x right, y up, z towards the eye)
uniform float uAlpha;
uniform vec3 uTint;
uniform vec4 uShadow; // the Earth's shadow on the disc: its middle (x, y), its umbra's and penumbra's radii (z, w), in the disc's radii (z 0: none)
varying vec2 vUv;
float mH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float mN(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mH(i), mH(i + vec2(1.0, 0.0)), f.x), mix(mH(i + vec2(0.0, 1.0)), mH(i + vec2(1.0, 1.0)), f.x), f.y);
}
float mF(vec2 p) { return 0.5 * mN(p) + 0.25 * mN(p * 2.03 + 1.7) + 0.125 * mN(p * 4.1 + 3.1) + 0.0625 * mN(p * 8.3 + 5.3); }
// a mare: a soft dark basin at c (the disc's radii), radius r, its shore ragged by the noise
float mare(vec2 q, vec2 c, vec2 r, float rag) { vec2 d = (q - c) / r; return smoothstep(1.0, 0.55, length(d) + rag); }
// the near side's face as we see it (north up): its maria where they are, the highlands mottled with
// craters, Tycho's and Copernicus's bright rays; on a sphere, so it foreshortens to the limb
float moonAlbedo(vec2 q, vec3 n) {
  vec2 s = n.xy / (0.6 + 0.4 * n.z); // (a little of the sphere's foreshortening into the noise)
  float rag = (mF(s * 6.0) - 0.5) * 0.7 + (mF(s * 17.0) - 0.5) * 0.25;
  float m = 0.0;
  m = max(m, mare(q, vec2(-0.3, 0.42), vec2(0.27, 0.24), rag));   // Imbrium
  m = max(m, mare(q, vec2(0.17, 0.42), vec2(0.15, 0.15), rag));   // Serenitatis
  m = max(m, mare(q, vec2(0.36, 0.14), vec2(0.2, 0.17), rag));    // Tranquillitatis
  m = max(m, mare(q, vec2(0.72, 0.3), vec2(0.11, 0.13), rag));    // Crisium
  m = max(m, mare(q, vec2(0.6, -0.12), vec2(0.13, 0.18), rag));   // Fecunditatis
  m = max(m, mare(q, vec2(0.38, -0.3), vec2(0.1, 0.1), rag));     // Nectaris
  m = max(m, mare(q, vec2(-0.17, -0.36), vec2(0.18, 0.13), rag)); // Nubium
  m = max(m, mare(q, vec2(-0.52, -0.38), vec2(0.1, 0.1), rag));   // Humorum
  m = max(m, mare(q, vec2(-0.62, 0.12), vec2(0.26, 0.42), rag));  // Procellarum
  m = max(m, mare(q, vec2(0.02, 0.73), vec2(0.42, 0.08), rag));   // Frigoris
  m = max(m, mare(q, vec2(-0.04, 0.2), vec2(0.12, 0.08), rag));   // Vaporum, Medii
  m = max(m, 0.85 * mare(q, vec2(-0.33, 0.06), vec2(0.13, 0.1), rag)); // Insularum
  m = max(m, mare(q, vec2(0.0, 0.02), vec2(0.07, 0.06), rag));
  // the highlands: bright, mottled; small craters (rings of light and shade)
  float hi = 0.86 + 0.24 * mF(s * 9.0 + 11.0);
  vec2 cg = s * 22.0;
  vec2 ci = floor(cg), cf = fract(cg) - 0.5;
  float cr = mH(ci);
  vec2 jit = vec2(mH(ci + 7.1), mH(ci + 3.3)) - 0.5;
  float cl = length(cf - jit * 0.4);
  float ring = cr > 0.8 ? smoothstep(0.08, 0.0, abs(cl - 0.12 * cr)) : 0.0;
  hi += 0.06 * ring - 0.05 * (cr > 0.8 ? smoothstep(0.1 * cr, 0.0, cl) : 0.0);
  float sea = 0.6 + 0.12 * mF(s * 14.0 + 3.0);
  float a = mix(hi, sea, m);
  // the rayed craters: Tycho (south), Copernicus, Kepler: bright cores, streaks across the maria
  for (int k = 0; k < 3; k++) {
    vec2 c = k == 0 ? vec2(-0.12, -0.72) : k == 1 ? vec2(-0.33, 0.2) : vec2(-0.6, 0.15);
    float sz = k == 0 ? 1.0 : 0.6;
    vec2 d = q - c;
    float L = length(d);
    float ang = atan(d.y, d.x);
    float ray = pow(mN(vec2(ang * 9.0, float(k) * 7.0)), 6.0) * smoothstep(0.75 * sz, 0.05, L) * (0.6 + 0.4 * mF(q * 30.0));
    a += 0.12 * ray + 0.3 * smoothstep(0.04 * sz, 0.01, L);
  }
  return a;
}
void main() {
  float r2 = dot(vUv, vUv);
  if (r2 > 1.0) discard;
  vec3 n = vec3(vUv, sqrt(1.0 - r2));
  float lit = smoothstep(-0.04, 0.08, dot(n, uLight));
  // in the Earth's shadow: greyed in the penumbra, the umbra a dim copper red (the sunsets round
  // the Earth's rim), darker toward its middle, a bluish rim at its edge (the ozone's)
  vec3 ecl = vec3(1.0);
  if (uShadow.z > 0.0) {
    float ds = length(vUv - uShadow.xy);
    float pen = smoothstep(uShadow.z, uShadow.w, ds);
    ecl = vec3(0.18 + 0.82 * pow(pen, 0.9));
    if (ds < uShadow.z) {
      float deep = ds / uShadow.z;
      ecl = mix(vec3(0.24, 0.045, 0.02), vec3(0.55, 0.16, 0.06), deep * deep) * 0.5 + vec3(0.04, 0.08, 0.12) * exp(-pow((ds - uShadow.z) / (0.12 * uShadow.z), 2.0));
    }
  }
  // its face: the maria and the highlands (moonAlbedo), at every phase, in the Earth's shadow too;
  // the limb a little darker (its dust throws the light back toward the sun: at full, not much)
  float alb = moonAlbedo(vUv, n) * (0.88 + 0.12 * n.z);
  vec3 col = uTint * alb * 0.92 * (0.06 + 0.94 * lit) * ecl; // (the dark side: a trace of earthshine)
  float edge = smoothstep(1.0, 0.92, r2);
  gl_FragColor = vec4(col, uAlpha * edge * max(lit, 0.18));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/**
 * The moon's colour and size by its height (° above the horizon): its light through the air (the
 * air mass, Kasten & Young; the extinction per air mass k = 0.09, 0.15, 0.32 magnitudes in red,
 * green, blue, more in haze: haze 0..1), white high up, yellow, then orange and red at the horizon,
 * the eye keeping some of its brightness; and the moon illusion (larger near the horizon, ×1.3) and
 * the refraction's flattening there. Returns { color (THREE.Color, its brightest channel ≤ 1), scale, squash }.
 */
export function moonTint(el, haze = 0, out = { color: new THREE.Color(), scale: 1, squash: 1 }) {
  const h = Math.max(-1, el);
  const X = Math.min(40, 1 / (Math.max(0, Math.sin((h * Math.PI) / 180)) + 0.50572 * (Math.max(0, h) + 6.07995) ** -1.6364));
  const k = 1 + 2 * Math.max(0, Math.min(1, haze));
  const t = [0.09, 0.15, 0.32].map((e) => 10 ** (-0.4 * e * k * (X - 1)));
  const m = Math.max(...t);
  const keep = m ** 0.6; // (the eye adapts: the low moon darker, not as dark as the air makes it)
  out.color.setRGB(((0.96 * t[0]) / m) * keep, ((0.95 * t[1]) / m) * keep, ((0.9 * t[2]) / m) * keep);
  const low = 1 - Math.max(0, Math.min(1, h / 25));
  out.scale = 1 + 0.3 * low * low;
  out.squash = 1 - 0.14 * (1 - Math.max(0, Math.min(1, (h + 1) / 7)));
  return out;
}

/** The stars' strength (0..1) by the sun's elevation (°) and the weather's grey (rain, a storm's dark). */
export function starOpacity(el, grey = 0) {
  return Math.max(0, Math.min(1, (-el - 4) / 8)) * (1 - 0.6 * Math.max(0, Math.min(1, grey))) * 0.9;
}
/**
 * The stars' fog: the optical depth straight up (× 1 / the sine of their height in the shader):
 * the haze's density over a layer STAR_HAZE m deep and the weather's fog (fog 0.3 hides all but a few).
 */
export const STAR_HAZE = 150;
export function starFogOf(density = 0, fog = 0) {
  return Math.max(0, density) * STAR_HAZE + 5 * Math.max(0, Math.min(1, fog));
}
/**
 * How much of a star's light comes through the cloud layer L (sim/clouds.js cloudLayer) along a
 * direction d (unit) from the eye: the dome's flat layer as the stars' shader has it (skyClouds).
 */
export function starThroughClouds(L, eye, d, range = 8000) {
  if (!(L.cover > 0)) return 1;
  const rise = L.base - eye[1];
  if (d[1] <= 0 || rise <= 0) return 1;
  const t = rise / (d[1] + 0.045);
  const den = cloudDensity(L, eye[0] + d[0] * t, eye[2] + d[2] * t);
  const ss = (a, b, x) => {
    const u = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return u * u * (3 - 2 * u);
  };
  const a = (1 - Math.exp(-den * 3.5)) * ss(0, 0.06, d[1]) * (1 - ss(0.75, 1, t / range));
  return 1 - a;
}
/** How much of a star at height h (sin of its elevation) shows through that fog (the shader's). */
export function starThrough(fogDepth, h) {
  return Math.exp(-((fogDepth / Math.max(h, 0.05)) ** 2));
}

/** The sky-view LUT's texture: half floats, RGBA, linear, clamped (row 0 the zenith). */
function lutTexture(W, H, data) {
  const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

export class SkyRenderer {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.visible = false;
    this.group.renderOrder = -2;
    scene.add(this.group);
    const U0 = CLOUD_SKY_UNIFORMS;
    this.uniforms = {
      uZenith: { value: new THREE.Color(0x6f9fd2) },
      uHorizon: { value: new THREE.Color(0x8fb7dc) },
      uGlow: { value: new THREE.Color(0xffffff) },
      uGlowK: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uSunCol: { value: new THREE.Color(0xfff2dd) },
      uSunDisc: { value: 1 },
      uFlash: { value: 0 },
      uUnder: { value: new THREE.Vector4(0, 0, 0, 0) }, // the water's colour, and 1 under the sea (setUnderwater)
      uGal: { value: new THREE.Matrix3() },
      uMilky: { value: 0 },
      uMilkyOct: { value: 2 },
      uSunR: { value: (1.5 * Math.PI) / 180 },
      uEcl: { value: new THREE.Vector4(0, 0, 0, 0) },
      uEclMoon: { value: new THREE.Vector3(0, -1, 0) },
      uSkyLut: { value: lutTexture(1, 1, new Uint16Array(4)) },
      uSkyLutK: { value: new THREE.Vector4(0, 1, Math.PI / 2, 0.01) },
      uSkyLutSun: { value: new THREE.Vector2(1, 0) },
      uSkyLutPeak: { value: 1 },
      ...CLOUD_UNIFORMS,
      ...CLOUD_SKY_UNIFORMS,
    };
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(1, 48, 24),
      new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: domeVert, fragmentShader: domeFrag, side: THREE.BackSide, depthWrite: false, fog: false }),
    );
    dome.renderOrder = -3;
    // (the WebGPU path draws it with its TSL port: render/tslMaterials.js skyMaterial; not enumerable, nothing else sees it)
    Object.defineProperty(dome.material.userData, 'tsl', { value: 'sky' });
    // the clouds as a volume (render/clouds.js CloudRenderer, set by the view: this.clouds): its
    // picture is of the view's own camera, so only that draw reads it; the environment map's and
    // the water's mirror's draws look up through the flat layer
    this.clouds = null;
    this.cloudHook = (renderer, scene, camera) => {
      const C = this.clouds;
      const vol = !!C?.ok && camera === C.camera;
      U0.uCloudVol.value = vol ? 1 : 0;
      if (vol) {
        const rt = renderer.getRenderTarget();
        const db = rt ?? renderer.getDrawingBufferSize((this._db ??= new THREE.Vector2()));
        U0.uCloudInvRes.value.set(1 / db.width, 1 / db.height);
      }
      dome.material.uniformsNeedUpdate = true;
    };
    dome.onBeforeRender = this.cloudHook;
    alwaysDrawn(dome, 'the sky: round the camera');
    this.dome = dome;
    this.group.add(dome);
    // the night sky: the catalogue's stars and the planets (one points draw), the meteors, the
    // aurora (render/nightSky.js), behind the clouds as the dome is
    this.night = new NightSky(this.group, this.uniforms, this.cloudHook);
    this.stars = this.night.stars;
    this.starU = this.night.starU;
    // the moon (drawn ~4× its size: a real one would be a speck)
    this.moonU = { uLight: { value: new THREE.Vector3(0, 0, 1) }, uAlpha: { value: 1 }, uTint: { value: new THREE.Color(0xf4f1e6) }, uShadow: { value: new THREE.Vector4(0, 0, 0, 0) } };
    this.moon = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ uniforms: this.moonU, vertexShader: moonVert, fragmentShader: moonFrag, transparent: true, depthWrite: false, fog: false }));
    this.moon.renderOrder = -1;
    // (the WebGPU path: its TSL port, render/tslFx.js moonMaterial)
    Object.defineProperty(this.moon.material.userData, 'tsl', { value: 'moon' });
    alwaysDrawn(this.moon, 'the sky: round the camera');
    this.group.add(this.moon);
    this.sunDir = new THREE.Vector3(0, 1, 0);
    this.moonDir = new THREE.Vector3(0, -1, 0);
    this.cols = skyColors(45);
    this.moonLook = moonTint(45);
    this.lunar = null;
    // the physical sky (render/atmosphere.js): its tier (configure), the air, the LUTs; the aerial perspective's
    this.lutTier = null;
    this.air = null;
    this.baker = null;
    this.front = null; // (the whole LUT drawn: the baker's rows copied in when it is done)
    this.lutSunY = null;
    this.lutGain = 1;
    this.lutW = 0;
    this.apOn = 0;
  }

  /** The quality's preset (render/quality.js): the night sky's share (render/nightSky.js SKY_TIERS), the LUTs' (P.skyLut). */
  configure(P) {
    this.night.configure(P);
    this.uniforms.uMilkyOct.value = this.night.tier.milky;
    const T = P?.skyLut ?? null;
    const key = T ? JSON.stringify([T.lut, T.steps]) : '0';
    this.lutTier = T;
    if (key !== this._lutKey) {
      this._lutKey = key;
      this.baker = null;
      this.front = null;
      this.lutSunY = null;
      this.uniforms.uSkyLutK.value.x = 0;
    }
  }

  /**
   * The air for a haze (0..1: the weather's), its transmittance and multi-scattering LUTs baked again when it has
   * changed by the rules' step; the sky-view LUT begun for the sun (sunY: its direction's y) when it has moved the
   * rules' degrees (whole at once the first time, else a tier's rows a frame: stepLut).
   */
  bakeFor(sunY, haze = 0) {
    const T = this.lutTier;
    if (!T || !T.lut) return false;
    const B = SKY_RULES.bake;
    const hq = Math.round(Math.max(0, Math.min(1, haze)) / B.hazeStep) * B.hazeStep;
    let fresh = false;
    if (!this.air || Math.abs(this.air.haze - hq) > 1e-6) {
      this.air = airOf(hq);
      this.trans = bakeTransmittance(this.air);
      this.multi = bakeMulti(this.air, this.trans);
      this.apExt = aerialExtinction(this.air);
      fresh = true;
    }
    if (!this.baker || fresh) this.baker = new SkyViewBaker(this.air, this.trans, this.multi, T.lut, T.steps);
    const el = (y) => (Math.asin(Math.max(-1, Math.min(1, y))) * 180) / Math.PI;
    if (!fresh && this.front && this.lutSunY != null && Math.abs(el(sunY) - el(this.lutSunY)) < B.sunDeg) return false;
    if (!fresh && this.front && !this.baker.done && Math.abs(el(sunY) - el(this.baker.sunY)) < B.sunDeg) return false;
    this.baker.begin(sunY);
    if (!this.front) this.stepLut(Infinity);
    return true;
  }

  /** The LUT for the sky last set (set): baked for its sun if it must be, its gain, its share of the dome. */
  applyLut() {
    if (this.lutTier?.lut && this._sunY != null) {
      this.bakeFor(this._sunY, this._airHaze);
      if (this.front) this.matchGain();
    }
    this.lutW = this.front && this.lutTier?.lut ? (this._lutFade ?? 0) : 0;
    this.uniforms.uSkyLutK.value.x = this.lutW;
  }

  /** Each frame: a tier's rows of the sky-view LUT baked; when it is whole, drawn (its texture, its gain). */
  stepLut(rows = this.lutTier?.rows ?? 0) {
    const b = this.baker;
    if (!b || b.done || !(rows > 0)) return false;
    if (!b.step(rows)) return false;
    const n = b.W * b.H;
    this.front = Float32Array.from(b.data);
    const half = new Uint16Array(n * 4);
    for (let i = 0; i < n; i++) {
      half[i * 4] = THREE.DataUtils.toHalfFloat(b.data[i * 3]);
      half[i * 4 + 1] = THREE.DataUtils.toHalfFloat(b.data[i * 3 + 1]);
      half[i * 4 + 2] = THREE.DataUtils.toHalfFloat(b.data[i * 3 + 2]);
      half[i * 4 + 3] = 15360; // (1.0)
    }
    const U = this.uniforms;
    const old = U.uSkyLut.value;
    U.uSkyLut.value = lutTexture(b.W, b.H, half);
    old.dispose();
    this.lutSunY = b.sunY;
    this.lutW = this.lutTier?.lut ? (this._lutFade ?? 0) : 0;
    U.uSkyLutK.value.x = this.lutW;
    const [zh, beta] = skyViewHorizon(this.air);
    U.uSkyLutK.value.z = zh;
    U.uSkyLutK.value.w = beta;
    this.matchGain();
    return true;
  }

  /** The LUT's radiance along d (world, y up; the sun's azimuth the uniform's) into out: the drawn one (front). */
  lutAt(d, out = [0, 0, 0], sunXZ = null) {
    if (!this.front || !this.baker) return ((out[0] = out[1] = out[2] = 0), out);
    const S = sunXZ ?? [this.uniforms.uSkyLutSun.value.x, this.uniforms.uSkyLutSun.value.y];
    const b = this.baker, keep = b.data;
    b.data = this.front;
    b.at(d, S, out);
    b.data = keep;
    return out;
  }

  /** The LUT's gain: its zenith and horizon (across from the sun) as bright as the keyed sky's (at most gainMax). */
  matchGain() {
    const z = this.lutAt([0, 1, 0], [0, 0, 0], [1, 0]), h = this.lutAt([0, 0.02, 1], [0, 0, 0], [1, 0]);
    const C = this.cols;
    const keyed = lum3(C.zenith.r, C.zenith.g, C.zenith.b) + lum3(C.horizon.r, C.horizon.g, C.horizon.b);
    const lut = lum3(...z) + lum3(...h);
    this.lutGain = lut > 1e-6 ? Math.min(DOME.gainMax, keyed / lut) : 0;
    this.uniforms.uSkyLutK.value.y = this.lutGain;
    const G = C.glow;
    this.lutPeak = DOME.peak * Math.max(lum3(C.zenith.r, C.zenith.g, C.zenith.b), lum3(C.horizon.r, C.horizon.g, C.horizon.b), lum3(G.r, G.g, G.b) * C.glowK);
    this.uniforms.uSkyLutPeak.value = this.lutPeak;
  }

  /**
   * The dome's colour along d (world, y up) as its shader draws it, but the sun's disc, the stars and the clouds: the
   * keyed gradient and glow, the LUT's share (the aerial perspective's table: aerial).
   */
  domeAt(d, out = [0, 0, 0]) {
    const U = this.uniforms, Z = U.uZenith.value, H = U.uHorizon.value, G = U.uGlow.value, K = U.uGlowK.value, S = U.uSunDir.value;
    const h = d[1], hp = Math.max(h, 0), sm = (a, b, x) => smooth01(a, b, x);
    const t = Math.pow(sm(0, 1, hp), 0.55), u = sm(0, -0.25, h);
    const c = Math.max(0, d[0] * S.x + d[1] * S.y + d[2] * S.z);
    const hl = Math.hypot(d[0], d[2]) || 1e-5, sl = Math.hypot(S.x, S.z) || 1e-5;
    const side = Math.max(0, (d[0] * S.x + d[2] * S.z) / (hl * sl));
    const band = Math.pow(side, 2.5) * Math.exp(-Math.abs(h) * 7);
    const g = Math.max(0, Math.min(0.9, K * (0.75 * band + 0.6 * Math.pow(c, 6))));
    const add = K * Math.pow(c, 90) * 0.6;
    const L = this.lutW > 0 ? this.lutAt(d, (this._la ??= [0, 0, 0])) : null;
    const w = this.lutW * sm(-DOME.below, 0, h);
    const ll = L ? lum3(L[0], L[1], L[2]) * this.lutGain : 0, lk = ll > 1e-5 ? Math.min(1, (this.lutPeak ?? 1) / ll) : 1;
    for (const [k, ch] of [[0, 'r'], [1, 'g'], [2, 'b']]) {
      let v = H[ch] + (Z[ch] - H[ch]) * t;
      v = v + (H[ch] * 0.7 - v) * u;
      v = v + (G[ch] - v) * g + G[ch] * add;
      if (L) v = v + (L[k] * this.lutGain * lk - v) * w;
      out[k] = v;
    }
    return out;
  }

  /**
   * The aerial perspective of the frame (render/view.js): on (the tier's and the scene's: outdoors, the sky drawn, not
   * under the sea), the weather's fog (0..1: its grey kept over the far land). The sky's table in the sun's frame.
   */
  aerial(on = true, fog = 0) {
    const T = this.lutTier, k = on && T?.aerial > 0 && this.air && this.group.visible && !this.uniforms.uUnder.value.w ? T.aerial : 0;
    this.apOn = k;
    if (!k) return setAerial({ strength: 0 });
    const S = this.sunDir, sl = Math.hypot(S.x, S.z), sx = sl > 1e-5 ? S.x / sl : 1, sz = sl > 1e-5 ? S.z / sl : 0;
    // (the table's directions are in the sun's frame, the sun along +x: turned to the world's)
    const skyAt = (d, out) => this.domeAt([d[0] * sx - d[2] * sz, d[1], d[0] * sz + d[2] * sx], out);
    return setAerial({ strength: k, fogShare: 1 - Math.min(1, SKY_RULES.aerial.fogGrey * Math.max(0, fog)), sunXZ: [sx, sz], ext: this.apExt, skyAt });
  }

  /**
   * The sky for the state of the moment (sim/sky.js skyState) and the weather's grey (0 clear
   * .. 1 overcast). Returns its horizon colour (the fog, the background, the water's mirror).
   * opts: { city (a town's glow 0..1), W (the weather's settings: the meteors' clock), haze }.
   * In a solar eclipse the sky's colours are those of the sun at state.skyEl (deep twilight in
   * totality), the sun's disc covered by the moon's, the corona and the horizon's glow drawn.
   */
  set(state, grey = 0, horizon = new THREE.Color(), opts = {}) {
    const el = state.sun.elevation;
    const skyEl = state.skyEl ?? el;
    skyColors(skyEl, this.cols);
    const U = this.uniforms;
    this.sunDir.fromArray(state.sun.dir);
    this.moonDir.fromArray(state.moon.dir);
    U.uSunDir.value.copy(this.sunDir);
    sunColor(el, U.uSunCol.value);
    // under cloud: grey, as bright as the sky is
    const lum = (c) => 0.3 * c.r + 0.59 * c.g + 0.11 * c.b;
    const greyOf = (c) => new THREE.Color().setScalar(lum(c) * 0.95);
    U.uZenith.value.copy(this.cols.zenith).lerp(greyOf(this.cols.zenith), grey);
    U.uHorizon.value.copy(this.cols.horizon).lerp(greyOf(this.cols.horizon), grey);
    U.uGlow.value.copy(this.cols.glow);
    U.uGlowK.value = this.cols.glowK * (1 - 0.85 * grey);
    U.uSunDisc.value = el > -1 ? 1 - grey : 0;
    // the physical sky: baked for this sun (render/atmosphere.js), its share by day and under clear skies
    const sd = this.sunDir, sh = Math.hypot(sd.x, sd.z);
    if (sh > 1e-5) U.uSkyLutSun.value.set(sd.x / sh, sd.z / sh);
    this._lutFade = smooth01(DOME.fadeEl[0], DOME.fadeEl[1], skyEl) * (1 - Math.max(0, Math.min(1, grey))) * (state.eclipse?.solar ? 0 : 1);
    this._sunY = sd.y;
    this._airHaze = opts.airHaze ?? 0;
    this.applyLut();
    // (the stars, the planets, the meteors, the aurora: render/nightSky.js; each hidden by the cloud
    // in front of it and by the haze and the fog: starFog)
    const cover = CLOUD_UNIFORMS.uCloudCover.value;
    const lm = this.night.set(state, { grey, cover, city: opts.city ?? 0, W: opts.W ?? null });
    this.starU.uStarOpacity.value = 0.95 * (1 - 0.6 * Math.max(0, Math.min(1, grey)));
    // the Milky Way: under a dark sky only (no moon, no town, no twilight)
    U.uMilky.value = Math.max(0, Math.min(1, (lm - 4.6) / 1.4)) * (1 - grey);
    U.uGal.value.set(...this.night.galactic);
    // a solar eclipse: the moon's disc over the sun's, the corona near and in totality, the horizon's glow
    const sol = state.eclipse?.solar;
    if (sol) {
      const corona = sol.total ? 1 : Math.max(0, Math.min(1, (sol.obscuration - 0.993) / 0.007)) ** 2 * 0.4;
      const glow = sol.total ? 1 : Math.max(0, Math.min(1, (sol.obscuration - 0.96) / 0.04)) * 0.35;
      U.uEcl.value.set((sol.rs * Math.PI) / 180, (sol.rm * Math.PI) / 180, corona * (1 - grey), glow * (1 - 0.7 * grey));
      U.uEclMoon.value.fromArray(state.moon.dir);
    } else U.uEcl.value.set(0, 0, 0, 0);
    this.solar = !!sol;
    // the moon: above the horizon, fainter by day, hidden by cloud; orange and larger low down (moonTint);
    // greyed and red in the Earth's shadow (its disc's shading: update); in a solar eclipse the dome draws it
    const m = state.moon;
    const night = Math.max(0, Math.min(1, (2 - skyEl) / 10));
    this.moon.visible = m.elevation > -1 && !sol;
    this.moonU.uAlpha.value = (0.35 + 0.65 * night) * (1 - 0.9 * grey) * (1 - 0.6 * cover);
    moonTint(m.elevation, Math.min(1, grey + (opts.haze ?? 0)), this.moonLook);
    this.moonU.uTint.value.copy(this.moonLook.color).multiplyScalar(0.55 + 0.45 * night);
    this.lunar = state.eclipse?.lunar ? { ...state.eclipse.lunar, lat: state.lat, lst: state.lst } : null;
    return horizon.copy(U.uHorizon.value);
  }

  /**
   * The haze and the fog in front of the stars (each frame: render/view.js): the scene's fog density
   * (per m) over a layer ~150 m deep, and the weather's fog (0..1), which hides them.
   */
  starFog(density = 0, fog = 0) {
    this.night.setFog(starFogOf(density, fog));
  }

  /** Under the sea (a THREE.Color: the water's) or not (null): the dome turns to the water, no moon or stars. */
  setUnderwater(col) {
    const U = this.uniforms.uUnder.value;
    if (col) U.set(col.r, col.g, col.b, 1);
    else U.w = 0;
    this.stars.visible = !col;
    this.night.under = !!col;
    if (this.moon) this.moon.userData.underHidden = !!col;
  }

  /**
   * Each frame: round the camera, just inside its far plane; the moon faces it, lit from the sun;
   * the stars twinkle, the meteors fly, the aurora ripples (time: the view's seconds, dt the frame's).
   */
  update(camera, time = 0, dt = 0) {
    if (!this.group.visible) return;
    // (the sky-view LUT: a tier's rows a frame while one is being baked; one begun if the tier came after the sky was set)
    if (this.lutTier?.lut && !this.baker && this._sunY != null) this.applyLut();
    this.stepLut();
    if (this.moon?.userData.underHidden) this.moon.visible = false;
    const R = camera.far * 0.85;
    this.group.position.copy(camera.position);
    this.dome.scale.setScalar(R);
    this.stars.scale.setScalar(R);
    this.night.meteorMesh.scale.setScalar(R);
    this.night.auroraGroup.scale.setScalar(R * 0.97);
    if (this.night.under) this.night.meteorMesh.visible = this.night.auroraGroup.visible = false;
    else this.night.update(time, dt);
    const md = this.moonDir;
    this.moon.position.copy(md).multiplyScalar(R * 0.9);
    const ms = R * 0.9 * Math.tan((2.2 * Math.PI) / 180) * this.moonLook.scale;
    this.moon.scale.set(ms, ms * this.moonLook.squash, ms);
    // facing the eye (the dome's centre), upright
    this.moon.quaternion.setFromRotationMatrix((this._m ??= new THREE.Matrix4()).lookAt((this._o ??= new THREE.Vector3()), this.moon.position, (this._y ??= new THREE.Vector3(0, 1, 0))));
    // the sun's direction in the disc's frame: its right, its up, towards the eye
    const q = this.moon.quaternion;
    const right = (this._r ??= new THREE.Vector3()).set(1, 0, 0).applyQuaternion(q);
    const up = (this._u ??= new THREE.Vector3()).set(0, 1, 0).applyQuaternion(q);
    const eye = (this._e ??= new THREE.Vector3()).set(0, 0, 1).applyQuaternion(q);
    // (seen from the moon the sun lies along sunDir − a little of the moon's own direction: far off, the same)
    const L = (this._l ??= new THREE.Vector3()).copy(this.sunDir).sub((this._t ??= new THREE.Vector3()).copy(md).multiplyScalar(0.0026)).normalize();
    this.moonU.uLight.value.set(L.dot(right), L.dot(up), L.dot(eye));
    // the Earth's shadow on it (sim/sky.js lunarEclipse: geocentric), in the disc's radii
    const E = this.lunar;
    if (E) {
      const toDir = (ra, dec, v) => {
        const p = horizontalOf(ra, dec, E.lat, E.lst);
        return v.fromArray(directionOf(p.azimuth, p.elevation));
      };
      const sd = toDir(E.shadow.ra, E.shadow.dec, (this._sh ??= new THREE.Vector3()));
      const mg = toDir(E.moon.ra, E.moon.dec, (this._mg ??= new THREE.Vector3()));
      sd.sub(mg);
      const rm = (E.rm * Math.PI) / 180;
      this.moonU.uShadow.value.set(sd.dot(right) / rm, sd.dot(up) / rm, E.ru / E.rm, E.rp / E.rm);
    } else this.moonU.uShadow.value.set(0, 0, 0, 0);
  }
}
