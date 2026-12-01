import * as THREE from 'three';
import { WATER_GLSL, WATER_SURFACE_GLSL } from './waterOptics.js';
import { WATER_UNIFORMS } from './waterSurface.js';
import { PUDDLE } from '../sim/rainPuddles.js';

const MAX = 80000;

/**
 * The rain water standing on the ground (sim/rainPuddles.js): a still sheet over each column with
 * water on it, the scene mirrored in it where it lies at the mirror's level (render/waterMirror.js),
 * else the sky, by the Fresnel equations (2 % looking down, a mirror at a glancing look); the
 * ground seen through the rest (a few centimetres of water bend it by less than a pixel: the ground
 * drawn under it is that), the sun's glint, the rain's rings on it; shallow ones fading out at
 * their edges into wet ground.
 */
export class RainPuddleRenderer {
  constructor(parent) {
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.aDepth = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1);
    geo.setAttribute('aDepth', this.aDepth);
    const mat = new THREE.MeshStandardMaterial({ color: 0x141a1f, roughness: 0.04, metalness: 0, transparent: true, depthWrite: false });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, WATER_UNIFORMS);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aDepth;\nvarying float vPD;\nvarying vec3 vPW;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvPD = aDepth;\nvPW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying float vPD;\nvarying vec3 vPW;\nuniform vec3 uWSky;\nvec3 pwN;\n${WATER_GLSL}\n${WATER_SURFACE_GLSL}`)
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
// a film fades into the wet ground, a puddle stands
diffuseColor.a = smoothstep(${PUDDLE.min.toFixed(4)}, 0.012, vPD) * 0.92;
vec2 pr = wRainRings(vPW.xz) + wShakeRipples(vPW.xz); // (and the ground's tremble: sim/shake.js)
float pn = (wNoise(vPW.xz * 3.0 + uWTime * 0.3) - 0.5) * 0.04;
pwN = normalize(vec3(pr.x + pn, 1.0, pr.y - pn));`,
        )
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize((viewMatrix * vec4(pwN, 0.0)).xyz);')
        .replace(
          '#include <opaque_fragment>',
          `{
  vec3 V = normalize(cameraPosition - vPW);
  float fr = wFresnel(dot(pwN, V));
  // over the ground drawn under it: the reflected share, and the muddy water's own colour (by its
  // depth) over the rest that is let through, as one blend: a = F + (1 - F)·body
  float body = diffuseColor.a * 0.5;
  float a = fr + (1.0 - fr) * body;
  outgoingLight = (wReflection(vPW, pwN, uWSky * 0.9) * fr + outgoingLight * (1.0 - fr) * body) / max(a, 1e-3);
  outgoingLight += wGlint(pwN, V, vPW.xz, 0.0) / max(a, 0.05);
  diffuseColor.a = a * smoothstep(${PUDDLE.min.toFixed(4)}, 0.006, vPD);
}
#include <opaque_fragment>`,
        );
    };
    mat.customProgramCacheKey = () => 'rain-puddles-v2';
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    parent.add(this.mesh);
    this.m = new THREE.Matrix4();
  }

  setWorld(world) {
    this.world = world;
    this.seen = -1;
    this.mesh.count = 0;
    this.levels = [];
  }

  update(dt) {
    const P = this.world?.puddles;
    if (!P) {
      this.mesh.count = 0;
      this.levels = [];
      return;
    }
    this.t = (this.t ?? 0) + dt;
    if (P.version === this.seen || this.t < 0.5) return;
    this.t = 0;
    this.seen = P.version;
    const { nx, nz, h, depth, base } = P;
    const m = this.m;
    const ad = this.aDepth.array;
    let n = 0;
    const levels = {};
    for (let cz = 0; cz < nz && n < MAX; cz++)
      for (let cx = 0; cx < nx && n < MAX; cx++) {
        const c = cx + nx * cz;
        const d = depth[c];
        if (d < PUDDLE.min) continue;
        // (the relief is the water's: drawn no lower than the voxel's top it lies on)
        const y = Math.max(base[c] + d, Math.round(base[c] / h) * h);
        m.makeScale(h * 1.02, 1, h * 1.02).setPosition((cx + 0.5) * h, y + 0.004, (cz + 0.5) * h);
        this.mesh.setMatrixAt(n, m);
        ad[n] = d;
        n++;
        // the levels the puddles lie at (by 10 cm), and where: the mirror's (render/waterMirror.js)
        const L = (levels[Math.round(y * 10)] ??= { y: y + 0.004, n: 0, box: [cx * h, cz * h, (cx + 1) * h, (cz + 1) * h] });
        L.n++;
        L.box[0] = Math.min(L.box[0], cx * h);
        L.box[1] = Math.min(L.box[1], cz * h);
        L.box[2] = Math.max(L.box[2], (cx + 1) * h);
        L.box[3] = Math.max(L.box[3], (cz + 1) * h);
      }
    this.levels = Object.values(levels);
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.aDepth.needsUpdate = true;
  }
}
