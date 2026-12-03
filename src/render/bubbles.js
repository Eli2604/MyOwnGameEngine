import * as THREE from 'three';

/**
 * The bubbles under water (sim/waterBody.js w.bubbles: the air a body takes down when it falls in,
 * rising, growing, wobbling, bursting at the surface): one point each, a silvery ring with a bright
 * rim and the sky's glint, sized by its radius (drawn a little larger: each stands for a few).
 * Opaque, drawn before the water: the water's refraction (render/waterMirror.js, the scene behind
 * it) shows them through the surface, bent, dimmed and tinted by the depth as the bed is.
 * Costs: nothing with no bubbles (hidden); up to BUBBLES.max points updated a frame.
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
    this.points.frustumCulled = false;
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

  update(camera, height) {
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
