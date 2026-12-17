import * as THREE from 'three';
import { VERT, FRAG } from './breath.js';
import { particlesFor } from './particles.js';
import { cullDynamic } from './culling.js';

/**
 * Drops off wet people and animals (the sculpting tool's phase 5; render/bodyWeatherFx.js spawns
 * them): cheap points near the camera only, falling under gravity from where they leave him (his
 * hands, chin, a coat's hem, the end of his hair), gone where they meet the ground; a dog's
 * shake-off flings a ring of them; rain on the Rig's stage (rainAround) the same points longer.
 * One draw for all of them, at most `max` alive.
 */
export class BodyDrips {
  constructor(parent, max = 900) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.age = new Float32Array(max);
    this.life = new Float32Array(max);
    this.floor = new Float32Array(max);
    this.size = new Float32Array(max);
    this.s0 = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.a0 = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.col = new Float32Array(max * 3).fill(-1); // (a drop's own colour, linear; -1: the water's)
    this.n = 0;
    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    this.alphaAttr = new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.posAttr);
    geo.setAttribute('aSize', this.sizeAttr);
    geo.setAttribute('aAlpha', this.alphaAttr);
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { uScale: { value: 800 }, uColor: { value: new THREE.Color(0.78, 0.85, 0.93) } },
      transparent: true,
      depthWrite: false,
    });
    this.points = new THREE.Points(geo, this.material);
    cullDynamic(this.points, { pad: 0.5 }); // (the sphere round the drops alive: render/culling.js)
    this.points.renderOrder = 3;
    this.points.name = 'bodyDrips';
    parent.add(this.points);
    this.light = 1;
  }

  /** A drop at p (world), velocity v, falling to floor (m), its size (m), how long it may last (s); grav: 0 a snowflake (falls at its own pace); col: its colour (linear rgb: wine, blood; none: water's). */
  spawn(p, v = [0, 0, 0], floor = 0, size = 0.012, life = 1.5, alpha = 0.6, grav = 1, col = null) {
    if (this.n >= this.max) return false;
    const i = this.n++;
    for (let c = 0; c < 3; c++) {
      this.pos[i * 3 + c] = p[c];
      this.vel[i * 3 + c] = v[c];
    }
    this.age[i] = 0;
    this.life[i] = life;
    this.floor[i] = floor;
    this.s0[i] = size;
    this.a0[i] = alpha;
    this.grav[i] = grav;
    for (let c = 0; c < 3; c++) this.col[i * 3 + c] = col ? col[c] : -1;
    this.size[i] = size;
    this.alpha[i] = 0;
    return true;
  }

  /** A shake-off: a ring of drops flung out round p (a dog's body), radius r. */
  shake(p, r = 0.3, n = 12, floor = 0) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2, sp = 1.5 + Math.random() * 2.5;
      this.spawn([p[0] + Math.cos(a) * r, p[1] + (Math.random() - 0.3) * r * 0.6, p[2] + Math.sin(a) * r], [Math.cos(a) * sp, 0.8 + Math.random() * 1.5, Math.sin(a) * sp], floor, 0.01 + Math.random() * 0.008, 1.2, 0.7);
    }
  }

  /** Rain falling round a point (the Rig's stage preview): rate drops a second within r m, the wind [x, z]. */
  rainAround(c, rate, dt, r = 2.5, wind = [0, 0], floor = 0) {
    this.acc = (this.acc ?? 0) + rate * dt;
    while (this.acc >= 1) {
      this.acc -= 1;
      const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * r;
      const h = 3.5;
      this.spawn([c[0] + Math.cos(a) * d - wind[0] * 0.5, c[1] + h, c[2] + Math.sin(a) * d - wind[1] * 0.5], [wind[0], -6.5, wind[1]], floor, 0.007, 1.2, 0.45);
    }
  }

  /** Each frame: gravity, the air's drag, gone at the floor or the end of their life. */
  update(dt, uScale) {
    this.material.uniforms.uScale.value = uScale;
    let j = 0;
    const g = 9.81 * dt;
    const drag = Math.exp(-dt * 0.6);
    for (let i = 0; i < this.n; i++) {
      const age = (this.age[i] += dt);
      if (age >= this.life[i]) continue;
      const k = i * 3;
      if (this.grav[i] > 0) {
        this.vel[k] *= drag;
        this.vel[k + 2] *= drag;
        this.vel[k + 1] -= g * this.grav[i];
      }
      if (this.vel[k + 1] < -8) this.vel[k + 1] = -8;
      for (let c = 0; c < 3; c++) this.pos[k + c] += this.vel[k + c] * dt;
      if (this.pos[k + 1] <= this.floor[i]) continue;
      // (a drop drawn a little long as it falls: bigger the faster, the size of a streak's blur)
      this.size[i] = this.s0[i] * (this.grav[i] > 0 ? 1 + Math.min(1.5, -this.vel[k + 1] * 0.12) : 1);
      this.alpha[i] = this.a0[i] * Math.min(1, age * 20) * this.light;
      if (j !== i) this.copy(i, j);
      j++;
    }
    for (let i = j; i < this.n; i++) this.alpha[i] = 0;
    this.n = j;
    this.posAttr.needsUpdate = this.sizeAttr.needsUpdate = this.alphaAttr.needsUpdate = true;
    this.points.geometry.setDrawRange(0, Math.max(1, this.n));
    // drawn by the one particle system where the view has one (a stream of 'splash': drops lit by the
    // scene, forward scattering against the light: PLAN3 EB)
    const fx = particlesFor(this.points);
    if (fx) {
      const S = (this.stream ??= fx.stream('bodyDrips', 'splash', this.pos.length / 3));
      const c = this.material.uniforms.uColor.value, L = Math.max(0.05, this.light ?? 1);
      S.begin();
      for (let i = 0; i < this.n; i++) {
        const own = this.col[i * 3] >= 0;
        S.add(this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2], this.size[i], own ? this.col[i * 3] : c.r, own ? this.col[i * 3 + 1] : c.g, own ? this.col[i * 3 + 2] : c.b, this.alpha[i] / L);
      }
      S.end();
      this.points.visible = false;
    }
  }

  copy(i, j) {
    for (let c = 0; c < 3; c++) {
      this.pos[j * 3 + c] = this.pos[i * 3 + c];
      this.vel[j * 3 + c] = this.vel[i * 3 + c];
      this.col[j * 3 + c] = this.col[i * 3 + c];
    }
    this.age[j] = this.age[i];
    this.life[j] = this.life[i];
    this.floor[j] = this.floor[i];
    this.s0[j] = this.s0[i];
    this.a0[j] = this.a0[i];
    this.grav[j] = this.grav[i];
    this.size[j] = this.size[i];
    this.alpha[j] = this.alpha[i];
  }

  clear() {
    this.n = 0;
    this.alpha.fill(0);
    this.acc = 0;
  }

  dispose() {
    this.points.parent?.remove(this.points);
    this.points.geometry.dispose();
    this.material.dispose();
  }
}
