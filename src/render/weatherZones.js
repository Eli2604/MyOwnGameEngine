import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { zoneWeight } from '../sim/weatherZones.js';
import { MATERIALS } from '../sim/materials.js';
import { cullStatic } from './culling.js';

// what stands on the ground, not the ground: the fog bank lies under the trees, not on their crowns
/** The tree stuffs (a column's top under a crown is the ground under it): also render/view.js fogGroundY. */
export const TREE_MAT = Uint8Array.from(MATERIALS, (m) => (['bark', 'oak', 'willow', 'pine', 'leaves', 'needles', 'twigs', 'deadWood'].includes(m.name) ? 1 : 0));

/**
 * Weather zones as seen (library/models/weatherZone.json): a fog zone's bank lying over its ground and,
 * walking into it, the air thick round you.
 *
 * With the post-processing on (render/post.js) the bank is a volume (GroundFogPass): along each
 * pixel's ray, from the eye to what the depth buffer holds there (or far off: the sky), the fog's
 * density is summed through the zones it crosses: the zone's own fog by where it is (its soft
 * outline), thick at the ground and thinning with the height over it (the world's ground under it:
 * a map of its columns' tops), gone above the bank's height, broken up by slow drifting noise. What
 * is behind is dimmed by the fog in front of it and the fog's colour (the scene's) takes its place,
 * so the bank fades with depth and with height and closes round you as you walk into it (the
 * points it was drawn as were cut off flat by the ground and the trunks: a white wall, a smear).
 * Without the post-processing (the lowest quality) it is the soft puffs it was, and fogAt thickens
 * the scene's fog round the eye.
 */
export const GROUND_FOG_ZONES = 4;
/**
 * The volume on or off (off: the points, as before). It was off a while: on high (the ambient
 * occlusion on, the pass blending over the frame) the great forest drew dark and fogged all over.
 * Two faults: the renderer cleared the frame before the fog was blended over it (autoClear), and
 * the bank lay on the tops of the columns, the trees' crowns, so the whole forest under the canopy
 * stood inside it. Both mended (render(): no clear when blending; the ground under the trees).
 */
export const GROUND_FOG = { on: true };

const FOG_FRAG = /* glsl */ `
uniform sampler2D tDiffuse;
uniform highp sampler2D tDepth;
uniform highp sampler2D tGround;
uniform mat4 uProjInv, uViewInv, uRootInv;
uniform vec3 uCamL, uCol;
uniform vec4 uZ[${GROUND_FOG_ZONES}];  // centre x, z; across x, z
uniform vec4 uZ2[${GROUND_FOG_ZONES}]; // half width, half depth, edge (a share of it), fog (0..1)
uniform vec4 uZ3[${GROUND_FOG_ZONES}]; // the bank's height (m), its falloff (m), the zone's highest ground
uniform vec2 uGround; // 1 / the world's size in x, z (m)
uniform int uN;
uniform float uTime, uSteps, uFar, uDensity, uBlend;
varying vec2 vUv;

float gfH(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float gfN(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(gfH(i), gfH(i + vec3(1.0, 0.0, 0.0)), f.x), mix(gfH(i + vec3(0.0, 1.0, 0.0)), gfH(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
             mix(mix(gfH(i + vec3(0.0, 0.0, 1.0)), gfH(i + vec3(1.0, 0.0, 1.0)), f.x), mix(gfH(i + vec3(0.0, 1.0, 1.0)), gfH(i + vec3(1.0)), f.x), f.y), f.z);
}
// the zone's weight at a point (sim/weatherZones.js zoneWeight)
float gfW(int k, vec2 p) {
  vec2 d = p - uZ[k].xy;
  vec2 uv = vec2(dot(d, uZ[k].zw), dot(d, vec2(-uZ[k].w, uZ[k].z)));
  float r = length(uv / uZ2[k].xy);
  float e = uZ2[k].z;
  float t = clamp((r - (1.0 - e)) / e, 0.0, 1.0);
  return 1.0 - t * t * (3.0 - 2.0 * t);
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
  float tau = 0.0;
  // (the steps' start dithered per pixel: no bands)
  float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  for (int k = 0; k < ${GROUND_FOG_ZONES}; k++) {
    if (k >= uN) break;
    float top0 = uZ3[k].x, H = uZ3[k].y;
    float top = uZ3[k].z + top0;
    float t0 = 0.0, t1 = L;
    // (only where the ray is under the bank's top and inside the zone's outline)
    if (abs(rd.y) > 1e-5) {
      float tt = (top - ro.y) / rd.y;
      if (rd.y > 0.0) t1 = min(t1, tt); else t0 = max(t0, tt);
    } else if (ro.y > top) continue;
    vec2 oc = ro.xz - uZ[k].xy;
    float R = max(uZ2[k].x, uZ2[k].y);
    float a = dot(rd.xz, rd.xz);
    if (a > 1e-8) {
      float b = dot(oc, rd.xz), cc = dot(oc, oc) - R * R;
      float disc = b * b - a * cc;
      if (disc <= 0.0) continue;
      float sq = sqrt(disc);
      t0 = max(t0, (-b - sq) / a);
      t1 = min(t1, (-b + sq) / a);
    } else if (dot(oc, oc) > R * R) continue;
    if (t1 <= t0) continue;
    float dt = (t1 - t0) / uSteps;
    float sig = uZ2[k].w * uDensity;
    for (int i = 0; i < 24; i++) {
      if (float(i) >= uSteps) break;
      vec3 p = ro + rd * (t0 + (float(i) + jit) * dt);
      float w = gfW(k, p.xz);
      if (w <= 0.0) continue;
      float g = texture2D(tGround, p.xz * uGround).r;
      float hab = p.y - g;
      float h = exp(-max(hab, 0.0) / H) * (1.0 - smoothstep(top0 * 0.5, top0, hab));
      vec3 q = p * vec3(0.08, 0.2, 0.08) + vec3(uTime * 0.03, uTime * 0.004, uTime * 0.017);
      float n = gfN(q);
      tau += sig * w * h * (0.3 + 1.4 * n * n) * dt;
    }
  }
  float T = exp(-tau);
  // (blended over the frame where it is drawn into, or the frame read and written anew)
  gl_FragColor = uBlend > 0.5 ? vec4(uCol, 1.0 - T) : vec4(mix(uCol, c.rgb, T), c.a);
}`;

/**
 * The fog banks as a volume over the frame (render/post.js: after the scene, the ambient occlusion
 * and the flames, before the bloom). Off while no zone has fog (FogBankRenderer.updatePass).
 */
export class GroundFogPass extends Pass {
  constructor() {
    super();
    this.uniforms = {
      tDiffuse: { value: null },
      tDepth: { value: null },
      tGround: { value: null },
      uProjInv: { value: new THREE.Matrix4() },
      uViewInv: { value: new THREE.Matrix4() },
      uRootInv: { value: new THREE.Matrix4() },
      uCamL: { value: new THREE.Vector3() },
      uCol: { value: new THREE.Color(0.7, 0.72, 0.75) },
      uZ: { value: Array.from({ length: GROUND_FOG_ZONES }, () => new THREE.Vector4()) },
      uZ2: { value: Array.from({ length: GROUND_FOG_ZONES }, () => new THREE.Vector4(1, 1, 0.5, 0)) },
      uZ3: { value: Array.from({ length: GROUND_FOG_ZONES }, () => new THREE.Vector4(1, 1, 0, 0)) },
      uGround: { value: new THREE.Vector2(1, 1) },
      uN: { value: 0 },
      uTime: { value: 0 },
      uSteps: { value: 12 },
      uFar: { value: 400 },
      uDensity: { value: GROUND_FOG_DENSITY },
      uBlend: { value: 0 },
    };
    this.quad = new FullScreenQuad(
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: FOG_FRAG,
        depthTest: false,
        depthWrite: false,
        transparent: true,
      }),
    );
    this.enabled = false;
    this.depthOf = null; // () => the scene's depth texture this frame, if not the read buffer's (render/post.js)
  }

  render(renderer, writeBuffer, readBuffer) {
    // the scene's depth: the read buffer's own (no ambient occlusion: the frame read, the fog over
    // it written to the other buffer), or the other buffer's (after the ambient occlusion, which
    // swapped them): then blended over the read buffer, as the other is the one its depth is in
    // (drawing into a buffer while reading its own depth is a feedback loop: nothing drawn, black)
    const depth = this.depthOf?.() ?? readBuffer.depthTexture;
    const over = depth !== readBuffer.depthTexture && !this.renderToScreen;
    const m = this.quad.material;
    this.uniforms.tDiffuse.value = over ? null : readBuffer.texture;
    this.uniforms.tDepth.value = depth;
    this.uniforms.uBlend.value = over ? 1 : 0;
    m.blending = over ? THREE.NormalBlending : THREE.NoBlending;
    this.needsSwap = !over;
    renderer.setRenderTarget(over ? readBuffer : this.renderToScreen ? null : writeBuffer);
    // (blended over the frame: the renderer must not clear it first. It did (autoClear): the frame
    // after the ambient occlusion wiped to black and the fog laid over that, the whole picture
    // dark and fogged)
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

/** The fog's extinction (per metre) at a zone's fog 1, at the ground. */
export const GROUND_FOG_DENSITY = 0.12;

const VERT = /* glsl */ `
attribute float aSize;
attribute float aAlpha;
uniform float uScale, uTime;
varying float vA;
void main() {
  vec3 p = position;
  p.x += sin(uTime * 0.05 + position.z * 0.1) * 2.0;
  p.z += cos(uTime * 0.04 + position.x * 0.1) * 2.0;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float d = -mv.z;
  gl_PointSize = min(1500.0, aSize * uScale / max(d, 0.1));
  // (one you are in, or about to be, fades: the air round you is the scene's fog)
  vA = aAlpha * smoothstep(2.0, 10.0, d);
}`;
const FRAG = /* glsl */ `
uniform vec3 uCol;
varying float vA;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r = dot(q, q);
  if (r > 1.0) discard;
  gl_FragColor = vec4(uCol, vA * (1.0 - r) * (1.0 - r));
}`;

export class FogBankRenderer {
  constructor(parent) {
    this.parent = parent;
    this.uniforms = { uScale: { value: 400 }, uTime: { value: 0 }, uCol: { value: new THREE.Color(0xd8dde2) } };
    this.points = null;
  }

  setWorld(world) {
    this.world = world;
    this.fogZones = (world?.weatherZones ?? []).filter((q) => q.params.fog > 0).slice(0, GROUND_FOG_ZONES);
    this.groundTex?.dispose();
    this.groundTex = null;
    if (this.fogZones.length) {
      // the ground's height (m) per column: what the bank lies on (the tops of the columns, under
      // the trees: their crowns' tops made the bank stand as high as the canopy, the whole forest
      // under it drawn fogged and dark)
      const { nx, ny, nz, h, colTop, mat } = world;
      const a = new Float32Array(nx * nz);
      for (let i = 0; i < a.length; i++) {
        let y = colTop[i];
        const x = i % nx, z = (i - x) / nx;
        while (y > 0) {
          const m = mat[x + nx * (y + ny * z)];
          if (m && !TREE_MAT[m]) break;
          y--;
        }
        a[i] = (y + 1) * h;
      }
      this.groundH = a;
      const t = new THREE.DataTexture(a, nx, nz, THREE.RedFormat, THREE.FloatType);
      t.magFilter = t.minFilter = THREE.NearestFilter; // (a float texture: linear filtering is an extension)
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      t.needsUpdate = true;
      this.groundTex = t;
    }
    if (this.points) {
      this.parent.remove(this.points);
      this.points.geometry.dispose();
      this.points = null;
    }
    const Z = (world?.weatherZones ?? []).filter((q) => q.params.fog > 0);
    if (!Z.length) return;
    const pos = [], size = [], alpha = [];
    let s = 17;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const { nx, nz, h, colTop } = world;
    for (const q of Z) {
      const p = q.params;
      const n = Math.round(Math.min(600, Math.max(30, (p.width * p.depth) / 30)));
      for (let k = 0, tries = 0; k < n && tries < n * 6; tries++) {
        const u = (rnd() - 0.5) * p.width, v = (rnd() - 0.5) * p.depth;
        const x = q.c[0] + q.across[0] * u - q.across[2] * v, z = q.c[2] + q.across[2] * u + q.across[0] * v;
        const f = zoneWeight(q, x, z);
        if (f < 0.25) continue;
        const cx = Math.floor(x / h), cz = Math.floor(z / h);
        const g = cx >= 0 && cz >= 0 && cx < nx && cz < nz ? (colTop[cx + nx * cz] + 1) * h : q.c[1];
        // (thicker low down: most of the bank near the ground)
        const y = g + p.fogHeight * rnd() ** 2 * 0.8 + 0.5;
        pos.push(x, y, z);
        size.push(5 + rnd() * 8);
        alpha.push(Math.min(0.5, p.fog * 0.45 * f));
        k++;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('aSize', new THREE.Float32BufferAttribute(size, 1));
    geo.setAttribute('aAlpha', new THREE.Float32BufferAttribute(alpha, 1));
    this.points = new THREE.Points(geo, new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false }));
    cullStatic(this.points, size.reduce((a, b) => Math.max(a, b), 0) + 4); // (the bank's puffs stand still: their sphere, by the widest of them and its drift)
    this.points.renderOrder = 4;
    this.parent.add(this.points);
  }

  /**
   * The volume (GroundFogPass) for this frame: on while a zone has fog and the frame goes through
   * the post-processing (`post`), the points hidden then. camera: the view's; root: the world's
   * group; steps: along each ray (the quality's).
   */
  updatePass(pass, post, camera, root, time, fogColour, steps = 12) {
    const on = !!(GROUND_FOG.on && pass && post && this.fogZones?.length && this.groundTex);
    if (pass) pass.enabled = on;
    if (this.points) this.points.visible = !on;
    if (!on) return false;
    const U = pass.uniforms;
    const w = this.world;
    U.tGround.value = this.groundTex;
    U.uGround.value.set(1 / (w.nx * w.h), 1 / (w.nz * w.h));
    U.uProjInv.value.copy(camera.projectionMatrixInverse);
    U.uViewInv.value.copy(camera.matrixWorld);
    U.uRootInv.value.copy(root.matrixWorld).invert();
    U.uCamL.value.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(U.uRootInv.value);
    U.uTime.value = time;
    U.uSteps.value = steps;
    U.uFar.value = Math.max(100, Math.min(600, camera.far * 0.5));
    U.uN.value = this.fogZones.length;
    // (mist is grey-white: the scene's fog colour, the sky's blue in it halved)
    if (fogColour) {
      const c = U.uCol.value.copy(fogColour);
      const l = 0.3 * c.r + 0.59 * c.g + 0.11 * c.b;
      c.setRGB(l + (c.r - l) * 0.5, l + (c.g - l) * 0.5, l + (c.b - l) * 0.5);
    }
    this.fogZones.forEach((q, k) => {
      const p = q.params;
      const rx = p.width / 2, rz = p.depth / 2;
      U.uZ.value[k].set(q.c[0], q.c[2], q.across[0], q.across[2]);
      U.uZ2.value[k].set(rx, rz, Math.max(0.01, p.edge / Math.min(rx, rz)), p.fog);
      const fh = p.fogHeight ?? 8;
      // (a cenote's humid air: it lies on the pool, as deep as the shaft; the sun's shafts in it: render/media.js uZ4)
      const sh = Array.isArray(p.open);
      U.uZ3.value[k].set(fh, sh ? fh * 0.9 : Math.max(0.6, fh * 0.3), sh ? p.base : this.zoneTop(q), 0);
      U.uZ4?.value[k].set(sh ? p.base : 0, sh ? p.shafts ?? 0 : 0, sh ? p.open[0] : 0, sh ? p.open[1] : 0);
    });
    return true;
  }

  /** The highest ground inside a zone (once): the bank's top is over it. */
  zoneTop(q) {
    if (q._gfTop != null) return q._gfTop;
    const { nx, nz, h, colTop } = this.world;
    let top = -1e9;
    const R = Math.max(q.params.width, q.params.depth) / 2;
    const x0 = Math.max(0, Math.floor((q.c[0] - R) / h)), x1 = Math.min(nx - 1, Math.ceil((q.c[0] + R) / h));
    const z0 = Math.max(0, Math.floor((q.c[2] - R) / h)), z1 = Math.min(nz - 1, Math.ceil((q.c[2] + R) / h));
    for (let z = z0; z <= z1; z += 2)
      for (let x = x0; x <= x1; x += 2) if (zoneWeight(q, (x + 0.5) * h, (z + 0.5) * h) > 0.25) top = Math.max(top, this.groundH ? this.groundH[x + nx * z] : (colTop[x + nx * z] + 1) * h);
    q._gfTop = top > -1e9 ? top : q.c[1];
    return q._gfTop;
  }

  /** light: the light the puffs have now (a colour, 1 a clear noon: render/view.js airLight). */
  update(time, viewportH, fogColour, light = null) {
    if (!this.points) return;
    this.uniforms.uTime.value = time;
    this.uniforms.uScale.value = viewportH * 0.9;
    // (fog is white-grey whatever the sky: a little of the sky's light in it)
    if (fogColour) this.uniforms.uCol.value.setRGB(0.86, 0.88, 0.9).lerp(fogColour, 0.2);
    // (lit by the light there is: by night a dim blue-grey, not noon's white)
    if (light) this.uniforms.uCol.value.multiply(light);
  }
}

/** The fog at the eye (0..1, or null: the world's): the zones' fog by where it stands and how high. */
export function fogAt(world, weather, p) {
  let fog = null;
  for (const q of world?.weatherZones ?? []) {
    if (!(q.params.fog >= 0)) continue;
    const top = q.c[1] + q.params.fogHeight;
    const f = zoneWeight(q, p[0], p[2]) * Math.max(0, Math.min(1, (top - p[1]) / 4 + 1));
    if (f <= 0) continue;
    const base = fog ?? weather.fog ?? 0;
    fog = base + (q.params.fog - base) * f;
  }
  return fog;
}
