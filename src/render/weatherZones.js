import * as THREE from 'three';
import { zoneWeight } from '../sim/weatherZones.js';

/**
 * Weather zones as seen (models/weatherZone.js): a fog zone's bank lying over its ground (soft
 * puffs, thicker low down, drifting a little with the wind) and, walking into it, the air thick
 * round you (fogAt: the scene's fog by the zones at the eye, above the bank: clear).
 */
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
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
    this.parent.add(this.points);
  }

  update(time, viewportH, fogColour) {
    if (!this.points) return;
    this.uniforms.uTime.value = time;
    this.uniforms.uScale.value = viewportH * 0.9;
    // (fog is white-grey whatever the sky: a little of the sky's light in it)
    if (fogColour) this.uniforms.uCol.value.setRGB(0.86, 0.88, 0.9).lerp(fogColour, 0.2);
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
