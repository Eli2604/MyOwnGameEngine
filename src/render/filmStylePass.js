/**
 * The film looks' passes (PLAN3 EL; cinema/filmStyles.js has their names, settings and sums), run by
 * render/cinePost.js over a world camera's picture (a movie, a film, Play's view option):
 *
 *   StylePass        the style (one shader per style, built when first used: #define MODE): the
 *                    print's (old film: weave, flicker, scratches, dust; VHS: smeared colour, jitter,
 *                    the tracking band; CCTV; heat haze), the drawn styles (manga, anime, comic book,
 *                    pencil, charcoal, ink and wash, watercolour, oil paint, pixel art, blueprint,
 *                    toon: ink outlines by the depth, the normals (from the depth) and the colour; cel
 *                    bands, screentone, halftone, hatching, washes, a Kuwahara filter, dithering), the
 *                    tilt-shift; the speed lines and impact frames of the drawn ones
 *   FlarePass        the lens flare: which lights are seen (a tiny pass: a few depth or brightness
 *                    taps round each, into a 8×1 target), then the glow, the starburst or the
 *                    anamorphic streak, the ghosts along the line through the middle and the halo
 *   VelocityBlurPass motion blur by the shutter: each pixel smeared along the way the camera moved it
 *                    (its depth back to the world, into the frame before), as long as the shutter is open
 */
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { GHOSTS } from '../cinema/filmStyles.js';

const VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const COMMON = /* glsl */ `
#include <packing>
uniform sampler2D tDiffuse;
uniform sampler2D tDepth;
uniform float hasDepth, cameraNear, cameraFar, time, amount, impact, speedLines, taps;
uniform vec2 resolution, viewTan, foe, bars;
varying vec2 vUv;
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float hash(vec2 p) { p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p *= 2.03; a *= 0.5; } return s; }
vec3 C(vec2 uv) { return texture2D(tDiffuse, clamp(uv, 0.0, 1.0)).rgb; }
float viewZ(vec2 uv) { return -perspectiveDepthToViewZ(texture2D(tDepth, clamp(uv, 0.0, 1.0)).x, cameraNear, cameraFar); }
vec3 viewPos(vec2 uv) { float z = viewZ(uv); return vec3((uv * 2.0 - 1.0) * viewTan * z, -z); }
bool isSky(vec2 uv) { return hasDepth > 0.5 && viewZ(uv) > cameraFar * 0.8; }
/** Ink: 0..1, from the colour's edges (Sobel), and with the depth: its creases (the normals) and steps. */
float inkAt(vec2 uv, float w, float colourWeight) {
  vec2 px = w / resolution;
  float tl = lum(C(uv + px * vec2(-1.0, 1.0))), t = lum(C(uv + px * vec2(0.0, 1.0))), tr = lum(C(uv + px * vec2(1.0, 1.0)));
  float l = lum(C(uv + px * vec2(-1.0, 0.0))), r = lum(C(uv + px * vec2(1.0, 0.0)));
  float bl = lum(C(uv + px * vec2(-1.0, -1.0))), b = lum(C(uv + px * vec2(0.0, -1.0))), br = lum(C(uv + px * vec2(1.0, -1.0)));
  float gx = -tl - 2.0 * l - bl + tr + 2.0 * r + br, gy = -bl - 2.0 * b - br + tl + 2.0 * t + tr;
  float e = smoothstep(0.25, 0.6, length(vec2(gx, gy))) * colourWeight;
  if (hasDepth > 0.5) {
    vec3 p0 = viewPos(uv), pr = viewPos(uv + vec2(px.x, 0.0)), pl = viewPos(uv - vec2(px.x, 0.0)), pu = viewPos(uv + vec2(0.0, px.y)), pd = viewPos(uv - vec2(0.0, px.y));
    float z0 = -p0.z;
    if (z0 < cameraFar * 0.8) {
      // steps in the depth (the second difference: a slanting plane has none)
      float lap = abs(pr.z + pl.z - 2.0 * p0.z) + abs(pu.z + pd.z - 2.0 * p0.z);
      e = max(e, smoothstep(0.015, 0.05, lap / z0));
      // creases: the normals either side
      vec3 nL = normalize(cross(p0 - pl, pu - pd)), nR = normalize(cross(pr - p0, pu - pd));
      vec3 nD = normalize(cross(pr - pl, p0 - pd)), nU = normalize(cross(pr - pl, pu - p0));
      float ne = (1.0 - dot(nL, nR)) + (1.0 - dot(nD, nU));
      e = max(e, smoothstep(0.12, 0.35, ne) * (1.0 - smoothstep(cameraFar * 0.2, cameraFar * 0.5, z0)));
    } else e *= 0.3;
  }
  return clamp(e, 0.0, 1.0);
}
vec3 discBlur(vec2 uv, float radiusPx, int n) {
  vec3 s = C(uv);
  for (int i = 1; i < 48; i++) {
    if (i >= n) break;
    float fi = float(i);
    float a = fi * 2.39996323;
    s += C(uv + vec2(cos(a), sin(a)) * sqrt(fi / float(n)) * radiusPx / resolution);
  }
  return s / float(n);
}
float hatch(vec2 p, float ang, float spacing, float dark) {
  vec2 dir = vec2(cos(ang), sin(ang));
  float s = dot(p, dir) / spacing + noise(p * 0.04) * 0.9;
  float d = abs(fract(s) - 0.5);
  float broken = smoothstep(0.2, 0.35, noise(vec2(dot(p, vec2(-dir.y, dir.x)) * 0.025, floor(s) * 3.1)));
  return dark * (1.0 - smoothstep(0.08, 0.24, d)) * broken;
}
float dots(vec2 p, float ang, float spacing, float v) {
  mat2 R = mat2(cos(ang), -sin(ang), sin(ang), cos(ang));
  float d = length(fract(R * p / spacing) - 0.5);
  return 1.0 - smoothstep(sqrt(v) * 0.62 - 0.06, sqrt(v) * 0.62 + 0.06, d);
}
vec3 rgb2yiq(vec3 c) { return vec3(dot(c, vec3(0.299, 0.587, 0.114)), dot(c, vec3(0.596, -0.274, -0.322)), dot(c, vec3(0.211, -0.523, 0.312))); }
vec3 yiq2rgb(vec3 y) { return vec3(y.x + 0.956 * y.y + 0.621 * y.z, y.x - 0.272 * y.y - 0.647 * y.z, y.x - 1.106 * y.y + 1.703 * y.z); }
vec3 kuwahara(vec2 uv, int r) {
  vec3 m0 = vec3(0.0), m1 = vec3(0.0), m2 = vec3(0.0), m3 = vec3(0.0);
  vec3 s0 = vec3(0.0), s1 = vec3(0.0), s2 = vec3(0.0), s3 = vec3(0.0);
  vec2 px = 1.4 / resolution;
  for (int j = 0; j <= 5; j++) {
    if (j > r) break;
    for (int i = 0; i <= 5; i++) {
      if (i > r) break;
      vec2 o = vec2(float(i), float(j)) * px;
      vec3 a = C(uv + vec2(-o.x, -o.y)), b = C(uv + vec2(o.x, -o.y)), c = C(uv + vec2(-o.x, o.y)), d = C(uv + o);
      m0 += a; s0 += a * a; m1 += b; s1 += b * b; m2 += c; s2 += c * c; m3 += d; s3 += d * d;
    }
  }
  float n = float((r + 1) * (r + 1));
  m0 /= n; m1 /= n; m2 /= n; m3 /= n;
  float v0 = dot(s0 / n - m0 * m0, vec3(1.0)), v1 = dot(s1 / n - m1 * m1, vec3(1.0)), v2 = dot(s2 / n - m2 * m2, vec3(1.0)), v3 = dot(s3 / n - m3 * m3, vec3(1.0));
  vec3 m = m0; float v = v0;
  if (v1 < v) { m = m1; v = v1; }
  if (v2 < v) { m = m2; v = v2; }
  if (v3 < v) { m = m3; }
  return m;
}
float bayer4(vec2 p) {
  vec2 q = mod(floor(p), 4.0);
  int i = int(q.x + q.y * 4.0);
  float b[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);
  return b[i] / 16.0 - 0.47;
}
`;

const STYLE_MAIN = /* glsl */ `
void main() {
  vec2 uv = vUv;
  vec2 f = (uv - bars) / (1.0 - 2.0 * bars);
  if (f.x < 0.0 || f.x > 1.0 || f.y < 0.0 || f.y > 1.0) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
  float aspect = resolution.x / resolution.y;
  vec2 p = uv * resolution;
  vec3 src = C(uv);
  vec3 col = src;
  float ink = 0.0;
  float fr = floor(time * 24.0);
#if MODE == 1
  // old film: the gate's weave, the flicker, scratches living a few frames, dust
  vec2 weave = vec2(hash(vec2(fr, 1.0)) - 0.5, hash(vec2(fr, 2.0)) - 0.5) * vec2(0.002, 0.004);
  col = C(uv + weave);
  col *= 1.0 + (hash(vec2(fr, 3.0)) - 0.5) * 0.16;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float life = floor(time * (2.0 + fi * 1.3));
    float x = hash(vec2(life, 7.0 + fi)) + sin(uv.y * 7.0 + fi + life) * 0.003;
    float w = 0.0005 + 0.0008 * hash(vec2(life, 13.0 + fi));
    float on = step(0.4, hash(vec2(life, 11.0 + fi)));
    float line = on * (1.0 - smoothstep(w * 0.5, w, abs(uv.x - x))) * (0.6 + 0.4 * noise(vec2(uv.y * 30.0, life)));
    col = mix(col, vec3(hash(vec2(life, 17.0 + fi)) > 0.5 ? 0.92 : 0.08), line * 0.7);
  }
  vec2 cell = floor(uv * vec2(24.0, 14.0));
  if (hash(cell + fr * 1.7) > 0.986) {
    vec2 c = (cell + vec2(hash(cell + fr), hash(cell - fr))) / vec2(24.0, 14.0);
    float d = length((uv - c) * vec2(aspect, 1.0)) + noise(uv * 300.0) * 0.002;
    col = mix(col, vec3(0.04), 1.0 - smoothstep(0.001, 0.0035, d));
  }
#elif MODE == 2
  // VHS: the lines jitter, the colour smeared sideways and late, scan lines, the tracking band, the head switch
  float line = floor(uv.y * 240.0);
  float jit = (noise(vec2(line * 0.37, time * 30.0)) - 0.5) * 0.003 + (hash(vec2(line, fr)) - 0.5) * 0.001;
  float band = fract(time * 0.07);
  float inBand = 1.0 - smoothstep(0.0, 0.025, abs(uv.y - (1.0 - band)));
  jit += inBand * (hash(vec2(line, time)) - 0.5) * 0.03;
  jit += (1.0 - step(0.025, uv.y)) * (0.015 + 0.01 * sin(time * 40.0));
  vec2 u2 = vec2(uv.x + jit, uv.y);
  vec3 y0 = rgb2yiq(C(u2));
  vec3 ch = vec3(0.0);
  int n = int(4.0 * taps) + 2;
  for (int i = 0; i < 12; i++) {
    if (i >= n) break;
    ch += rgb2yiq(C(u2 - vec2((float(i) * 2.5 + 2.0) / resolution.x, 0.0)));
  }
  ch /= float(n);
  col = yiq2rgb(vec3(y0.x * 0.95 + 0.03, ch.y * 0.9, ch.z * 0.9));
  col *= 0.93 + 0.07 * sin(uv.y * resolution.y * 1.6);
  col += (hash(p + time) - 0.5) * 0.05 + inBand * hash(vec2(uv.x * 200.0, time)) * 0.35;
#elif MODE == 3
  // CCTV: few lines, green-grey, noisy, the scan lines, a rolling bar
  vec2 g = vec2(300.0 * aspect, 300.0);
  vec2 u2 = (floor(uv * g) + 0.5) / g;
  float y = lum(C(u2)) * 1.15 + (hash(u2 * g + fr) - 0.5) * 0.12;
  col = vec3(y) * vec3(0.9, 1.0, 0.92);
  col *= 0.86 + 0.14 * sin(uv.y * 300.0 * 3.14159);
  col *= 0.9 + 0.1 * smoothstep(0.0, 0.1, fract(uv.y + time * 0.12));
#elif MODE == 4
  // heat haze: the picture shimmering, more far off (a long lens over hot ground)
  float far = hasDepth > 0.5 ? smoothstep(10.0, 150.0, viewZ(uv)) : 1.0 - smoothstep(0.3, 0.8, uv.y);
  vec2 n2 = vec2(noise(vec2(uv.x * 45.0, uv.y * 28.0 - time * 3.5)), noise(vec2(uv.x * 45.0 + 17.0, uv.y * 28.0 - time * 3.1))) - 0.5;
  col = C(uv + n2 * 0.007 * far);
#elif MODE == 10
  // manga: black ink lines, white, screentone dots for the shade, solid black in the dark
  ink = inkAt(uv, 1.0, 0.6);
  // (the mid-tones lifted: a grey picture is mostly screentone, only the darkest solid black)
  float y = pow(lum(src), 0.7);
  float shade = 1.0 - smoothstep(0.25, 0.62, y);
  float tone = dots(p, 0.785, 5.0, shade);
  float v = mix(1.0 - tone, 1.0, smoothstep(0.6, 0.66, y));
  v = mix(0.0, v, smoothstep(0.07, 0.12, y));
  if (isSky(uv)) v = 1.0;
  col = vec3(v * (1.0 - ink));
#elif MODE == 11
  // anime: cel bands keeping the colour, thin coloured lines, a soft sky
  ink = inkAt(uv, 1.0, 0.25);
  float y = lum(src);
  vec3 hue = src / max(y, 0.04);
  float band = 0.42 + 0.3 * smoothstep(0.16, 0.2, y) + 0.28 * smoothstep(0.52, 0.56, y);
  col = clamp(hue * band * 0.72, 0.0, 1.2);
  col = mix(vec3(lum(col)), col, 1.2);
  if (isSky(uv)) {
    vec3 s = vec3(0.0);
    for (int i = -4; i <= 4; i++) s += C(uv + vec2(float(i) * 0.012, float(i) * 0.03));
    col = s / 9.0 * 1.05;
  }
  col = mix(col, col * 0.25, ink * 0.9);
#elif MODE == 12
  // comic book: flat colours, halftone dots (cyan, magenta, yellow at their angles), heavy lines, the panel
  ink = max(inkAt(uv, 1.0, 0.7), inkAt(uv, 2.5, 0.4));
  // flat colours (lifted, richer), black Ben-Day dots for the shade, the lit parts plain
  vec3 lifted = pow(src, vec3(0.75));
  // (the brightness in four steps, the hue kept: no muddy colour turned olive or red by a step a channel)
  float ly = lum(lifted);
  vec3 q = clamp(lifted / max(ly, 0.04) * (floor(ly * 4.0 + 0.5) / 4.0 + 0.08), 0.0, 1.0);
  q = clamp(mix(vec3(lum(q)), q, 1.35), 0.0, 1.0);
  float shade = 1.0 - smoothstep(0.2, 0.55, lum(lifted));
  col = q * (1.0 - 0.75 * dots(p, 0.785, 6.0, shade * 0.7));
  col = mix(col, vec3(0.0), step(0.45, ink));
  vec2 ep = min(f, 1.0 - f) * vec2(resolution.x * (1.0 - 2.0 * bars.x), resolution.y * (1.0 - 2.0 * bars.y));
  float e = min(ep.x, ep.y);
  col = e < 10.0 ? vec3(1.0) : e < 14.0 ? vec3(0.0) : col;
#elif MODE == 13
  // pencil: paper, two layers of hatching by the darkness, grey outlines that wander
  vec2 wob = (vec2(noise(p * 0.02), noise(p * 0.02 + 9.0)) - 0.5) * 2.0 / resolution;
  ink = inkAt(uv + wob, 1.0, 0.8);
  float y = pow(lum(src), 0.75);
  float paper = 0.94 + 0.05 * fbm(p * 0.3);
  float h1 = hatch(p, 0.785, 5.0, 1.0 - smoothstep(0.3, 0.75, y));
  float h2 = hatch(p, -0.785, 5.0, 1.0 - smoothstep(0.08, 0.4, y));
  float gv = paper * (1.0 - 0.5 * h1) * (1.0 - 0.55 * h2) * (1.0 - 0.75 * ink * (0.6 + 0.4 * noise(p * 0.1)));
  col = vec3(gv) * vec3(1.0, 0.99, 0.95);
#elif MODE == 14
  // charcoal: toned paper, the dark rubbed in along the grain, thick smudged lines
  ink = inkAt(uv, 1.6, 0.7);
  float y = lum(discBlur(uv, 3.0, int(6.0 * taps) + 3));
  float dark = 1.0 - smoothstep(0.06, 0.7, y);
  vec2 rp = mat2(0.94, -0.34, 0.34, 0.94) * p;
  float grainP = fbm(rp * vec2(0.6, 0.06));
  float tooth = noise(p * 0.7);
  float gv = 1.0 - dark * (0.65 + 0.35 * grainP) * (0.75 + 0.25 * tooth);
  gv *= 1.0 - 0.85 * ink * (0.7 + 0.3 * tooth);
  col = vec3(0.88, 0.84, 0.76) * gv;
#elif MODE == 15
  // ink and wash (sumi-e): rice paper, washes of ink bleeding into it, brush lines
  vec2 bleed = (vec2(fbm(p * 0.015), fbm(p * 0.015 + 4.0)) - 0.5) * 6.0 / resolution;
  float y = lum(discBlur(uv + bleed, 4.0, int(8.0 * taps) + 3));
  float t = 1.0 - smoothstep(0.12, 0.85, y);
  float wash = floor(t * 3.0 + fbm(p * 0.02) * 0.7) / 3.0;
  if (isSky(uv)) wash = 0.0;
  ink = inkAt(uv + bleed, 1.6, 0.5) * (0.55 + 0.6 * noise(p * 0.015));
  vec3 paper = vec3(0.95, 0.92, 0.85) * (0.95 + 0.05 * fbm(p * 0.08)) * (1.0 - 0.04 * step(0.82, noise(p * vec2(0.5, 0.05))));
  col = paper * (1.0 - wash * 0.72) * (1.0 - clamp(ink, 0.0, 1.0) * 0.92);
#elif MODE == 16
  // watercolour: the colour soft and bleeding, darker at its wet edges, granulated, on paper
  vec2 wob = (vec2(fbm(p * 0.01), fbm(p * 0.01 + 7.0)) - 0.5) * 8.0 / resolution;
  vec3 c = discBlur(uv + wob, 5.0, int(14.0 * taps) + 4);
  // (the pigment pooling a little: a soft step towards a few tones, not hard bands)
  float cy = lum(c);
  vec3 qc = c / max(cy, 0.04) * (floor(cy * 5.0 + 0.5 + (fbm(p * 0.03) - 0.5) * 0.5) / 5.0);
  c = mix(c, clamp(qc, 0.0, 1.0), 0.35);
  float edge = inkAt(uv + wob, 2.0, 1.0);
  c *= 1.0 - 0.28 * edge;
  c *= 1.0 - 0.14 * noise(p * 0.45) * (1.0 - lum(c));
  vec3 paper = vec3(0.98, 0.96, 0.92) * (0.94 + 0.06 * fbm(p * 0.12));
  col = paper * mix(vec3(1.0), c, 0.88);
  col = mix(col, paper, 0.1);
#elif MODE == 17
  // oil paint: a Kuwahara filter (flat strokes with their edges kept), the canvas, the paint's relief
  col = kuwahara(uv, int(clamp(3.0 * taps, 1.0, 5.0)));
  float lr = lum(C(uv + vec2(2.0, 1.0) / resolution)) - lum(C(uv - vec2(2.0, 1.0) / resolution));
  col *= 1.0 + lr * 0.35;
  col *= 0.95 + 0.05 * sin(p.x * 1.7) * sin(p.y * 1.7);
  col = mix(vec3(lum(col)), col, 1.15);
#elif MODE == 18
  // pixel art: big pixels, few colours, ordered dithering, dark outlines
  vec2 g = vec2(180.0 * aspect * (1.0 - 2.0 * bars.x) / (1.0 - 2.0 * bars.y), 180.0);
  vec2 fc = (floor(f * g) + 0.5) / g;
  vec2 u2 = bars + fc * (1.0 - 2.0 * bars);
  vec3 c = C(u2);
  float d = bayer4(f * g) / 5.0;
  col = floor(clamp(c + d, 0.0, 1.0) * 5.0 + 0.5) / 5.0;
  ink = inkAt(u2, resolution.y / 180.0, 0.4);
  col = mix(col, col * 0.15, step(0.45, ink));
#elif MODE == 19
  // blueprint: white lines on blue, a grid
  ink = inkAt(uv, 1.0, 0.7);
  vec3 bg = vec3(0.07, 0.24, 0.52) * (0.95 + 0.05 * fbm(p * 0.05));
  vec2 gp = mod(p, 40.0), gq = mod(p, 200.0);
  float grid = max(step(gp.x, 1.0), step(gp.y, 1.0)) * 0.08 + max(step(gq.x, 1.5), step(gq.y, 1.5)) * 0.12;
  float y = lum(src);
  float h = hatch(p, 0.785, 7.0, (1.0 - smoothstep(0.05, 0.3, y)) * 0.5);
  col = bg + vec3(0.8, 0.9, 1.0) * clamp(grid + ink * 0.9 + h * 0.25, 0.0, 1.0);
#elif MODE == 20
  // toon: bands of colour, brighter, thick black lines
  ink = inkAt(uv, 1.5, 0.5);
  float y = lum(src);
  vec3 hue = src / max(y, 0.04);
  float band = 0.35 + 0.25 * smoothstep(0.12, 0.15, y) + 0.22 * smoothstep(0.35, 0.38, y) + 0.18 * smoothstep(0.65, 0.68, y);
  col = clamp(mix(vec3(band), hue * band * 0.75, 1.25), 0.0, 1.0);
  col *= 1.0 - step(0.4, ink) * 0.92;
#elif MODE == 30
  // tilt-shift: a band sharp, above and below blurred (a model railway seen close up), the colour richer
  float k = smoothstep(0.06, 0.36, abs(f.y - 0.45));
  col = k > 0.01 ? discBlur(uv, 12.0 * k, int(16.0 * taps) + 2) : src;
  col = mix(vec3(lum(col)), col, 1.3);
  col = (col - 0.5) * 1.08 + 0.5;
#endif
#if MODE >= 10 && MODE <= 12
  // speed lines (the camera moving fast: from where it heads) and impact frames
  vec2 d = (uv - foe) * vec2(aspect, 1.0);
  float ang = atan(d.y, d.x);
  float rr = length(d);
  if (speedLines > 0.0 || impact != 0.0) {
    float s = hash(vec2(floor(ang * 160.0 / 6.2832), floor(time * 12.0)));
    float lines = step(0.8, s) * smoothstep(0.2, 0.65, rr);
    col = mix(col, vec3(MODE == 11 ? 1.0 : 0.0), lines * max(speedLines, abs(impact)) * 0.85);
  }
  if (impact != 0.0) {
    float y = lum(src);
    float fig = max(1.0 - smoothstep(0.3, 0.5, y), step(0.35, ink));
    if (isSky(uv)) fig = 0.0;
    vec3 ground = impact > 0.0 ? vec3(1.0) : vec3(0.0);
    vec3 figure = impact > 0.0 ? vec3(0.0) : vec3(1.0);
    float s = hash(vec2(floor(ang * 160.0 / 6.2832), floor(time * 12.0)));
    vec3 imp = mix(ground, figure, fig);
    imp = mix(imp, figure, step(0.75, s) * smoothstep(0.25, 0.7, rr) * (1.0 - fig));
    col = mix(col, imp, abs(impact));
  }
#endif
  gl_FragColor = vec4(clamp(mix(src, col, amount), 0.0, 1.0), 1.0);
}`;

/** A style's material (one per mode, built when first used). */
export function styleMaterial(mode) {
  return new THREE.ShaderMaterial({
    defines: { MODE: mode },
    uniforms: {
      tDiffuse: { value: null },
      tDepth: { value: null },
      hasDepth: { value: 0 },
      cameraNear: { value: 0.1 },
      cameraFar: { value: 1000 },
      time: { value: 0 },
      amount: { value: 1 },
      impact: { value: 0 },
      speedLines: { value: 0 },
      taps: { value: 1 },
      resolution: { value: new THREE.Vector2(1, 1) },
      viewTan: { value: new THREE.Vector2(1, 1) },
      foe: { value: new THREE.Vector2(0.5, 0.5) },
      bars: { value: new THREE.Vector2(0, 0) },
    },
    vertexShader: VERT,
    fragmentShader: COMMON + STYLE_MAIN,
    depthTest: false,
    depthWrite: false,
  });
}

/** The style pass: the frame through one style's shader (the settings: cinema/filmStyles.js styleSettings). */
export class StylePass extends Pass {
  constructor() {
    super();
    this.mats = new Map();
    this.quad = new FullScreenQuad(null);
    this.enabled = false;
    this.mode = 0;
  }
  material(mode) {
    let m = this.mats.get(mode);
    if (!m) this.mats.set(mode, (m = styleMaterial(mode)));
    return m;
  }
  /** s: styleSettings; depth: the depth texture (or null); camera; size; time; bars. */
  set(s, { depth, camera, size, time, bars }) {
    this.enabled = !!s;
    if (!s) return;
    const m = this.material(s.mode);
    const u = m.uniforms;
    u.tDepth.value = depth;
    u.hasDepth.value = depth && s.depth ? 1 : 0;
    u.cameraNear.value = camera.near;
    u.cameraFar.value = camera.far;
    u.time.value = time;
    u.amount.value = s.amount;
    u.impact.value = s.impact;
    u.speedLines.value = s.speedLines;
    u.taps.value = s.taps;
    u.resolution.value.copy(size);
    const ty = Math.tan(((camera.fov ?? 60) * Math.PI) / 360);
    u.viewTan.value.set(ty * (camera.aspect ?? 1.78), ty);
    u.foe.value.set(s.foe[0], s.foe[1]);
    u.bars.value.set(bars[0], bars[1]);
    this.mode = s.mode;
  }
  render(r, writeBuffer, readBuffer) {
    const m = this.material(this.mode);
    m.uniforms.tDiffuse.value = readBuffer.texture;
    this.quad.material = m;
    r.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(r);
  }
  dispose() {
    for (const m of this.mats.values()) m.dispose();
    this.quad.dispose();
  }
}

/* ---------------- the lens flare ---------------- */

const MAX_SRC = 8;

const VIS = {
  vertexShader: VERT,
  fragmentShader: /* glsl */ `
#include <packing>
uniform sampler2D tDepth, tColor;
uniform float hasDepth, cameraNear, cameraFar;
uniform vec4 src[${MAX_SRC}];
uniform vec2 resolution;
varying vec2 vUv;
void main() {
  int i = int(gl_FragCoord.x);
  vec4 S = src[i];
  if (S.w <= 0.0) { gl_FragColor = vec4(0.0); return; }
  float vis = 0.0;
  float rad = S.z < 0.0 ? 0.012 * resolution.y : 4.0;
  for (int k = 0; k < 16; k++) {
    float fk = float(k);
    vec2 uv = S.xy + vec2(cos(fk * 2.4), sin(fk * 2.4)) * sqrt((fk + 0.5) / 16.0) * rad / resolution;
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) continue;
    float y = dot(texture2D(tColor, uv).rgb, vec3(0.2126, 0.7152, 0.0722));
    if (hasDepth > 0.5) {
      float z = -perspectiveDepthToViewZ(texture2D(tDepth, uv).x, cameraNear, cameraFar);
      // the sun: only where nothing stands in front (and the sky there is bright: clouds hide it)
      vis += S.z < 0.0 ? step(cameraFar * 0.8, z) * smoothstep(0.45, 0.85, y) : step(S.z * 0.97 - 0.3, z);
    } else vis += smoothstep(S.z < 0.0 ? 0.7 : 0.55, 0.95, y);
  }
  gl_FragColor = vec4(vis / 16.0);
}`,
};

const FLARE = {
  vertexShader: VERT,
  fragmentShader: /* glsl */ `
uniform sampler2D tDiffuse, tVis;
uniform vec4 src[${MAX_SRC}];
uniform vec3 srcCol[${MAX_SRC}];
uniform vec4 ghosts[8];
uniform vec3 ghostCol[8];
uniform int nSrc, nGhost;
uniform float amount, anamorphic, aspect;
varying vec2 vUv;
void main() {
  vec3 col = texture2D(tDiffuse, vUv).rgb;
  vec3 add = vec3(0.0);
  for (int i = 0; i < ${MAX_SRC}; i++) {
    if (i >= nSrc) break;
    float vis = texture2D(tVis, vec2((float(i) + 0.5) / ${MAX_SRC}.0, 0.5)).r;
    if (vis <= 0.002) continue;
    vec2 s = src[i].xy;
    vec3 c = srcCol[i] * vis;
    vec2 d = (vUv - s) * vec2(aspect, 1.0);
    float r = length(d);
    // the glow round it
    add += c * (exp(-r * 22.0) * 0.35 + 0.012 / (r * r * 300.0 + 1.0));
    if (anamorphic > 0.5) {
      // the anamorphic streak: long, thin, blue
      add += c * vec3(0.45, 0.65, 1.3) * exp(-abs(d.y) * 260.0) * exp(-abs(d.x) * 2.2) * 0.55;
    } else {
      // the starburst of the iris blades
      float a = atan(d.y, d.x);
      add += c * pow(abs(cos(a * 3.0 + 0.4)), 60.0) * exp(-r * 7.0) * 0.45;
    }
    // the ghosts: reflections between the lens's elements, along the line through the middle
    vec2 axis = vec2(0.5) - s;
    for (int g = 0; g < 8; g++) {
      if (g >= nGhost) break;
      vec2 gp = s + axis * ghosts[g].x;
      vec2 gd = (vUv - gp) * vec2(aspect, 1.0);
      if (anamorphic > 0.5) gd.x *= 0.55;
      float gr = length(gd);
      float sz = ghosts[g].y;
      float disc = (1.0 - smoothstep(sz * 0.82, sz, gr)) * (0.55 + 0.45 * smoothstep(0.0, sz, gr));
      vec3 gc = anamorphic > 0.5 ? mix(ghostCol[g], vec3(0.4, 0.6, 1.0), 0.6) : ghostCol[g];
      add += c * gc * disc * 0.1;
    }
    // the halo: a faint ring round the middle, on the light's side
    vec2 hc = (vUv - 0.5) * vec2(aspect, 1.0);
    float hr = length(hc);
    float facing = max(0.0, dot(hc / max(hr, 1e-4), normalize(-axis * vec2(aspect, 1.0) + 1e-5)));
    add += c * vec3(0.6, 0.8, 1.0) * exp(-pow((hr - 0.42) * 28.0, 2.0)) * pow(facing, 5.0) * 0.07;
  }
  gl_FragColor = vec4(col + add * amount, 1.0);
}`,
};

export class FlarePass extends Pass {
  constructor() {
    super();
    const srcs = () => Array.from({ length: MAX_SRC }, () => new THREE.Vector4(0, 0, 0, 0));
    this.visRT = new THREE.WebGLRenderTarget(MAX_SRC, 1, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
    this.vis = new THREE.ShaderMaterial({
      uniforms: { tDepth: { value: null }, tColor: { value: null }, hasDepth: { value: 0 }, cameraNear: { value: 0.1 }, cameraFar: { value: 1000 }, src: { value: srcs() }, resolution: { value: new THREE.Vector2(1, 1) } },
      ...VIS,
      depthTest: false,
      depthWrite: false,
    });
    this.flare = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        tVis: { value: this.visRT.texture },
        src: { value: srcs() },
        srcCol: { value: Array.from({ length: MAX_SRC }, () => new THREE.Vector3()) },
        ghosts: { value: GHOSTS.map(([t, size]) => new THREE.Vector4(t, size, 0, 0)) },
        ghostCol: { value: GHOSTS.map(([, , c]) => new THREE.Vector3(...c)) },
        nSrc: { value: 0 },
        nGhost: { value: 6 },
        amount: { value: 1 },
        anamorphic: { value: 0 },
        aspect: { value: 1.78 },
      },
      ...FLARE,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new FullScreenQuad(null);
    this.enabled = false;
    this._v = new THREE.Vector3();
  }
  /**
   * The lights (cinema/filmStyles.js flareLights: { kind, ref: { dir } (the sun) or { pos } (world), rgb,
   * weight }) put on the screen through the camera; f: { amount, anamorphic }, T: the tier's row.
   */
  set(f, lights, { camera, depth, size, T }) {
    const n = Math.min(lights.length, T.flare, MAX_SRC);
    this.enabled = !!f && f.amount > 0.01 && n > 0;
    if (!this.enabled) return;
    const V = this.vis.uniforms, F = this.flare.uniforms;
    let k = 0;
    for (let i = 0; i < n; i++) {
      const L = lights[i];
      const v = this._v;
      if (L.kind === 'sun') v.set(...L.ref.dir).multiplyScalar(camera.far * 0.5).add(camera.position);
      else v.set(...L.ref.pos);
      const z = -v.clone().applyMatrix4(camera.matrixWorldInverse).z;
      if (z <= camera.near) continue;
      v.project(camera);
      const u = v.x * 0.5 + 0.5, w = v.y * 0.5 + 0.5;
      if (u < -0.05 || u > 1.05 || w < -0.05 || w > 1.05) continue;
      // (fading out as it leaves the frame)
      const edge = Math.min(1, Math.max(0, Math.min(u, 1 - u, w, 1 - w) * 12 + 0.5));
      V.src.value[k].set(u, w, L.kind === 'sun' ? -1 : z, 1);
      F.src.value[k].set(u, w, 0, 0);
      F.srcCol.value[k].set(L.rgb[0], L.rgb[1], L.rgb[2]).multiplyScalar(L.weight * edge);
      k++;
    }
    for (let i = k; i < MAX_SRC; i++) V.src.value[i].set(0, 0, 0, 0);
    this.enabled = k > 0;
    F.nSrc.value = k;
    F.nGhost.value = Math.min(8, T.ghosts);
    F.amount.value = f.amount;
    F.anamorphic.value = f.anamorphic ? 1 : 0;
    F.aspect.value = size.x / Math.max(1, size.y);
    V.tDepth.value = depth;
    V.hasDepth.value = depth && T.flareDepth ? 1 : 0;
    V.cameraNear.value = camera.near;
    V.cameraFar.value = camera.far;
    V.resolution.value.copy(size);
  }
  render(r, writeBuffer, readBuffer) {
    this.vis.uniforms.tColor.value = readBuffer.texture;
    this.quad.material = this.vis;
    r.setRenderTarget(this.visRT);
    this.quad.render(r);
    this.flare.uniforms.tDiffuse.value = readBuffer.texture;
    this.quad.material = this.flare;
    r.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(r);
  }
  dispose() {
    this.visRT.dispose();
    this.vis.dispose();
    this.flare.dispose();
    this.quad.dispose();
  }
}

/* ---------------- motion blur by the camera's motion ---------------- */

const VELOCITY = {
  vertexShader: VERT,
  fragmentShader: /* glsl */ `
uniform sampler2D tDiffuse, tDepth, tPrev;
uniform mat4 invViewProj, prevViewProj;
uniform float scale, n, maxLen, hasPrev;
varying vec2 vUv;
void main() {
  float d = texture2D(tDepth, vUv).x;
  vec4 w = invViewProj * vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  w /= w.w;
  vec4 q = prevViewProj * w;
  vec2 prev = q.xy / q.w * 0.5 + 0.5;
  vec2 vel = (vUv - prev) * scale;
  if (hasPrev > 0.5) {
    // (what moves with the camera — the car a tracking shot follows — matches where it was on the screen
    // last frame better than where the camera's motion puts it: it is not smeared)
    vec3 cur = texture2D(tDiffuse, vUv).rgb;
    float dA = length(texture2D(tPrev, vUv).rgb - cur), dB = length(texture2D(tPrev, prev).rgb - cur);
    vel *= smoothstep(0.0, 0.04, dA - dB + 0.01);
  }
  float L = length(vel);
  if (L > maxLen) vel *= maxLen / L;
  if (L < 0.0005 || q.w <= 0.0) { gl_FragColor = texture2D(tDiffuse, vUv); return; }
  vec4 s = vec4(0.0);
  for (int i = 0; i < 16; i++) {
    if (float(i) >= n) break;
    s += texture2D(tDiffuse, vUv + vel * (float(i) / max(1.0, n - 1.0) - 0.5));
  }
  gl_FragColor = s / n;
}`,
};

export class VelocityBlurPass extends Pass {
  constructor() {
    super();
    this.mat = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, tDepth: { value: null }, tPrev: { value: null }, hasPrev: { value: 0 }, invViewProj: { value: new THREE.Matrix4() }, prevViewProj: { value: new THREE.Matrix4() }, scale: { value: 0 }, n: { value: 8 }, maxLen: { value: 0.05 } },
      ...VELOCITY,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.mat);
    // (the frame before, as it came in: to tell what moves with the camera)
    this.prevRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    this.copy = new THREE.ShaderMaterial({ uniforms: { tDiffuse: { value: null } }, vertexShader: VERT, fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 vUv; void main() { gl_FragColor = texture2D(tDiffuse, vUv); }', depthTest: false, depthWrite: false });
    this.copyQuad = new FullScreenQuad(this.copy);
    this.hasPrev = false;
    this.prev = new THREE.Matrix4();
    this.fresh = true;
    this.enabled = false;
  }
  /** scale: the shutter's open time over the frame's (cinema/look.js); taps; the camera now (its matrices updated). */
  set(scale, taps, depth, camera) {
    const u = this.mat.uniforms;
    const vp = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    u.invViewProj.value.copy(vp).invert();
    u.prevViewProj.value.copy(this.fresh ? vp : this.prev);
    u.scale.value = this.fresh ? 0 : scale;
    u.n.value = Math.max(2, taps);
    u.tDepth.value = depth;
    u.tPrev.value = this.prevRT.texture;
    u.hasPrev.value = this.fresh || !this.hasPrev ? 0 : 1;
    this.prev.copy(vp);
    this.fresh = false;
  }
  setSize(w, h) {
    this.prevRT.setSize(w, h);
    this.hasPrev = false;
  }
  render(r, writeBuffer, readBuffer) {
    this.mat.uniforms.tDiffuse.value = readBuffer.texture;
    r.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(r);
    this.copy.uniforms.tDiffuse.value = readBuffer.texture;
    r.setRenderTarget(this.prevRT);
    this.copyQuad.render(r);
    this.hasPrev = true;
  }
  dispose() {
    this.mat.dispose();
    this.quad.dispose();
    this.prevRT.dispose();
    this.copy.dispose();
    this.copyQuad.dispose();
  }
}
