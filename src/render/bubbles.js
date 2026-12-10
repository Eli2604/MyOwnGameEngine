import * as THREE from 'three';
import { WATER_UNIFORMS } from './waterSurface.js';
import { patchShow, PATCH } from '../sim/bubblePatches.js';
import { tiersOf } from './quality.js';
import { cullDynamic } from './culling.js';

/** The quality tiers' bubbles (render/quality.js `bubbles`: near, patches, far, rings). */
export const BUBBLE_TIERS = tiersOf('bubbles');

/**
 * The bubbles under water (sim/waterBody.js w.bubbles: the air a body takes down when it falls in,
 * rising, growing, wobbling, bursting at the surface): one point each, a silvery ring with a bright
 * rim and the sky's glint, sized by its radius (drawn a little larger: each stands for a few).
 * Opaque, drawn before the water: the water's refraction (render/waterMirror.js, the scene behind
 * it) shows them through the surface, bent, dimmed and tinted by the depth as the bed is.
 * Costs: nothing with no bubbles (hidden); up to BUBBLES.max points updated a frame.
 *
 * The patches a breath boils up in on the surface (sim/waterBody.js w.bubblePatches, PLAN3 EO): the
 * nearest of them within the tier's reach handed to the one water surface's shader (render/waterOptics.js
 * wBubblePatch: uWBubble, uWBubbleT), drawn on the sea and the inland water alike; how many, how far
 * and in how much detail by the quality tier (BUBBLE_TIERS); the sim told the tier's reach for drawn
 * bubbles (world.bubbleLod). Costs: a sort of ≤ 32 a frame; in the shader 8 slots, skipped when empty.
 */
const VERT = /* glsl */ `
  attribute float aR;
  uniform float uScale;
  varying float vR;
  void main() {
    vR = aR;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = clamp(aR * 5.0 * uScale / max(0.1, -mv.z), 0.0, 48.0);
    if (gl_PointSize < 1.0) gl_PointSize = 0.0;
    gl_Position = projectionMatrix * mv;
  }
`;
const FRAG = /* glsl */ `
  varying float vR;
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float r2 = dot(p, p) * 4.0;
    if (r2 > 1.0) discard;
    // (a sphere's look: the rim bright where it mirrors, the middle seen through, a glint up and to one side)
    float rim = smoothstep(0.45, 1.0, r2);
    float glint = smoothstep(0.035, 0.0, dot(p - vec2(-0.14, -0.16), p - vec2(-0.14, -0.16)));
    vec3 c = mix(vec3(0.34, 0.46, 0.5), vec3(0.88, 0.94, 0.96), rim) + glint;
    // (the middle of a big one let through: holes in the point)
    if (r2 < 0.25 && vR > 0.004 && fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) < 0.55) discard;
    gl_FragColor = vec4(c, 1.0);
  }
`;

export class BubbleRenderer {
  constructor(parent, max = 800) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.rad = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.radAttr = new THREE.BufferAttribute(this.rad, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.posAttr);
    g.setAttribute('aR', this.radAttr);
    this.material = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { uScale: { value: 600 } } });
    this.points = new THREE.Points(g, this.material);
    cullDynamic(this.points, { pad: 0.6 });
    this.points.visible = false;
    this.points.name = 'bubbles';
    parent.add(this.points);
    this.version = -1;
  }

  setWorld(world) {
    this.world = world;
    this.version = -1;
    this.points.visible = false;
  }

  /** The quality tier (render/quality.js preset name). */
  setTier(name) {
    this.tier = BUBBLE_TIERS[name] ?? BUBBLE_TIERS.medium;
  }

  /** The patches on the water to the shader: the nearest the tier draws, their strength, age and froth. */
  updatePatches(camera) {
    const w = this.world;
    const T = this.tier ?? BUBBLE_TIERS.medium;
    if (w) w.bubbleLod = T;
    const UB = WATER_UNIFORMS.uWBubble.value, UT = WATER_UNIFORMS.uWBubbleT.value;
    const P = w?.bubblePatches ?? [];
    const now = w?.time ?? 0;
    const c = camera.position;
    const near = (this._near ??= []);
    near.length = 0;
    for (const p of P) {
      const d = Math.hypot(p.x - c.x, p.z - c.z);
      const s = patchShow(p, now);
      if (d < T.far && s > 0.01) near.push({ p, d, s });
    }
    near.sort((a, b) => a.d - b.d);
    const n = Math.min(T.patches, near.length, UB.length);
    for (let k = 0; k < UB.length; k++) {
      const q = k < n ? near[k] : null;
      if (!q) {
        UB[k].set(0, 0, 0, 0);
        continue;
      }
      const p = q.p;
      // (the surface hides some of it as it hides it from the eye: rain's rings, waves, chop)
      UB[k].set(p.x, p.z, p.r, q.s * (1 - 0.5 * (p.hide ?? 0)) * Math.min(1, (T.far - q.d) / 20));
      UT[k].set(now - p.t0, (p.id * 0.618) % 1 * 10, Math.min(1, p.amt / PATCH.full), q.d > T.far * 0.6 ? Math.min(1, T.rings) : T.rings);
    }
    this.patchesDrawn = n;
  }

  update(camera, height) {
    this.updatePatches(camera);
    const B = this.world?.bubbles;
    if (!B || !B.n) {
      this.points.visible = false;
      return;
    }
    this.points.visible = true;
    this.material.uniforms.uScale.value = height / (2 * Math.tan(((camera.fov ?? 60) * Math.PI) / 360));
    if (B.version === this.version) return;
    this.version = B.version;
    const n = Math.min(B.n, this.max);
    for (let k = 0; k < n; k++) {
      this.pos[k * 3] = B.x[k];
      this.pos[k * 3 + 1] = B.y[k];
      this.pos[k * 3 + 2] = B.z[k];
      this.rad[k] = B.r[k];
    }
    this.points.geometry.setDrawRange(0, n);
    this.posAttr.needsUpdate = true;
    this.radAttr.needsUpdate = true;
  }

  dispose() {
    this.points.removeFromParent();
    this.points.geometry.dispose();
    this.material.dispose();
  }
}
