import * as THREE from 'three';
import { cullDynamic } from './culling.js';

/**
 * What the gravity and time zones look like (sim/gravity.js, sim/timeZones.js; the spells',
 * ai/zoneMagic.js), and the water that flies and floats in them (sim/zoneWater.js):
 *  - each zone's edge: a shell shimmering (a fresnel rim, ripples running over it), its inside
 *    tinted as a volume (the shell's far side adds as much as the way through the zone is long:
 *    deepest looking across its middle, faint at its edge): gravity violet (weightless a pale
 *    lilac, a light pull a moonlit grey-blue, a strong or sideways one a deep purple), slow time
 *    blue (deeper the slower; stasis a pale ice cyan), fast time warm; a spell's zone as strong as
 *    its fade;
 *  - trails behind what moves fast inside a fast zone (the men, the projectiles, the drops);
 *  - the rounds crawling through a slow zone (sim/explosions.js 'round'): a bright slug with its
 *    wake, seen;
 *  - the fountains' drops (points, each with a short streak along its way: the arc of a jet reads
 *    as a stream, not as specks) and the drifting globes of water (wobbling spheres).
 * Nothing is drawn, nor looked at, when the world has none of it.
 */
const MAX_ZONES = 12, MAX_ROUNDS = 48, MAX_GLOBES = 96, MAX_DROPS = 1000, MAX_TRAILS = 64, TRAIL_N = 10;
const STREAK = 0.06, STREAK_MAX = 0.35;

const shellVert = /* glsl */ `
  varying vec3 vN; varying vec3 vV; varying vec3 vP; varying vec3 vW;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vP = position;
    vW = wp.xyz;
    vN = normalize(mat3(modelMatrix) * normal);
    vV = normalize(cameraPosition - wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`;
// (the volume: on the shell's far side, the length of the way through the zone from where the view
// enters it, or from the eye if it is inside, to here; in the zone's own frame: uCenter, uHalf, uYaw)
const shellFrag = /* glsl */ `
  uniform vec3 uColor; uniform float uAlpha; uniform float uTime; uniform float uSpeed;
  uniform vec3 uCenter; uniform vec3 uHalf; uniform float uYaw; uniform float uSphere; uniform float uVol;
  varying vec3 vN; varying vec3 vV; varying vec3 vP; varying vec3 vW;
  vec3 toLocal(vec3 v) { float c = cos(uYaw), s = sin(uYaw); return vec3(c * v.x - s * v.z, v.y, s * v.x + c * v.z); }
  // (the fluid edge, PLAN3 DF: noise whose domain is warped by itself and carried along at the zone's pace)
  float hh(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  float nn(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hh(i), hh(i + vec3(1, 0, 0)), f.x), mix(hh(i + vec3(0, 1, 0)), hh(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(hh(i + vec3(0, 0, 1)), hh(i + vec3(1, 0, 1)), f.x), mix(hh(i + vec3(0, 1, 1)), hh(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
  float fb(vec3 p) { return 0.55 * nn(p) + 0.3 * nn(p * 2.1 + 3.7) + 0.15 * nn(p * 4.3 + 9.1); }
  void main() {
    float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
    float rim = pow(f, 2.5);
    float tt = uTime * uSpeed * 0.45;
    vec3 pp = vP * 3.2;
    vec3 wv = vec3(fb(pp + vec3(tt, 0.0, -tt)), fb(pp + vec3(-tt, tt, 5.2)), 0.0);
    float rip = smoothstep(0.25, 0.85, fb(pp + 2.4 * wv + vec3(0.0, -tt * 1.3, 0.0)));
    float a = uAlpha * (0.05 + rim * (0.55 + 0.45 * rip));
    vec3 col = uColor * (0.6 + 0.8 * rim);
    if (!gl_FrontFacing) {
      vec3 ro = toLocal(cameraPosition - uCenter);
      vec3 seg = vW - cameraPosition;
      float far = length(seg);
      vec3 rd = toLocal(seg / far);
      float near;
      if (uSphere > 0.5) {
        float b = dot(ro, rd), c = dot(ro, ro) - uHalf.x * uHalf.x;
        near = -b - sqrt(max(0.0, b * b - c));
      } else {
        vec3 inv = 1.0 / (rd + vec3(1e-6));
        vec3 t0 = (-uHalf - ro) * inv, t1 = (uHalf - ro) * inv;
        vec3 tn = min(t0, t1);
        near = max(max(tn.x, tn.y), tn.z);
      }
      float chord = max(0.0, far - max(near, 0.0));
      float vol = uVol * (1.0 - exp(-chord * 0.12));
      a = a * 0.5 + uAlpha * vol;
      col = mix(col, uColor, 0.6);
    }
    gl_FragColor = vec4(col, a);
  }`;

/**
 * A zone's colour: gravity by its pull (weightless a pale lilac, a light pull a moonlit grey-blue,
 * Earth's a violet, a strong or a sideways one deep purple); time: slow blue (stasis ice), fast warm.
 */
export function zoneColor(Z, time) {
  if (!time) {
    const P = Z.params;
    if (P.radial) return new THREE.Color(P.radial === 'in' ? 0x6a46e0 : 0xd0a8ff);
    const s = P.strength ?? 0;
    const side = Math.hypot(P.dirX ?? 0, P.dirZ ?? 0) > Math.abs(P.dirY ?? -1);
    if (s < 0.5) return new THREE.Color(0xc8a8ff);
    if (side) return new THREE.Color(0x8a4cff);
    if (s < 6) return new THREE.Color(0x8ab0ff).lerp(new THREE.Color(0xb8a8ff), s / 6);
    return new THREE.Color(0x9c7cff).lerp(new THREE.Color(0x6a3ad0), Math.min(1, (s - 9.81) / 20));
  }
  const r = Z.params.rate;
  if (r < 0.02) return new THREE.Color(0xc4f4ff);
  if (r < 1) return new THREE.Color(0x3f8cff).lerp(new THREE.Color(0x9fd4ff), r);
  return new THREE.Color(0xffb050).lerp(new THREE.Color(0xff5a20), Math.min(1, (r - 1) / 2));
}

export class ZoneFx {
  constructor(parent) {
    this.root = new THREE.Group();
    this.root.name = 'zoneFx';
    parent.add(this.root);
    this.sphere = new THREE.SphereGeometry(0.5, 40, 24);
    this.box = new THREE.BoxGeometry(1, 1, 1, 8, 8, 8);
    this.shells = Array.from({ length: MAX_ZONES }, () => {
      const mat = new THREE.ShaderMaterial({ vertexShader: shellVert, fragmentShader: shellFrag, uniforms: { uColor: { value: new THREE.Color() }, uAlpha: { value: 0 }, uTime: { value: 0 }, uSpeed: { value: 1 }, uCenter: { value: new THREE.Vector3() }, uHalf: { value: new THREE.Vector3(1, 1, 1) }, uYaw: { value: 0 }, uSphere: { value: 1 }, uVol: { value: 0.35 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
      const m = new THREE.Mesh(this.sphere, mat);
      m.visible = false;
      m.renderOrder = 5;
      this.root.add(m);
      return m;
    });
    const glow = (c, o) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false });
    // the rounds crawling: a slug and its wake along its way
    this.rounds = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.012, 0.03, 0.5, 6).rotateX(Math.PI / 2).translate(0, 0, -0.25), glow(0xfff0c0, 0.9), MAX_ROUNDS);
    this.rounds.count = 0;
    cullDynamic(this.rounds);
    // the globes of water
    this.globes = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshPhysicalMaterial({ color: 0xbfe6ff, roughness: 0.05, metalness: 0, transmission: 0.85, thickness: 0.3, transparent: true, opacity: 0.75, ior: 1.33 }), MAX_GLOBES);
    this.globes.count = 0;
    cullDynamic(this.globes);
    // the fountains' drops
    this.dropPos = new Float32Array(MAX_DROPS * 3);
    const dg = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(this.dropPos, 3));
    this.drops = new THREE.Points(dg, new THREE.PointsMaterial({ color: 0xd8efff, size: 0.07, transparent: true, opacity: 0.85, depthWrite: false }));
    cullDynamic(this.drops, { pad: 0.1 });
    // (each drop's streak: from where it is back along its way, STREAK s of it, at most STREAK_MAX m)
    this.streakPos = new Float32Array(MAX_DROPS * 6);
    const sg = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(this.streakPos, 3));
    this.streaks = new THREE.LineSegments(sg, new THREE.LineBasicMaterial({ color: 0xcfe8ff, transparent: true, opacity: 0.6, depthWrite: false }));
    cullDynamic(this.streaks);
    // the trails in the fast zones
    this.trailPos = new Float32Array(MAX_TRAILS * (TRAIL_N - 1) * 6);
    this.trailCol = new Float32Array(MAX_TRAILS * (TRAIL_N - 1) * 6);
    const tg = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(this.trailPos, 3)).setAttribute('color', new THREE.BufferAttribute(this.trailCol, 3));
    this.trails = new THREE.LineSegments(tg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
    cullDynamic(this.trails);
    this.root.add(this.rounds, this.globes, this.drops, this.streaks, this.trails);
    this.hist = new WeakMap();
    this.world = null;
    this.t = 0;
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._v = new THREE.Vector3();
    this._s = new THREE.Vector3();
    this._p = new THREE.Vector3();
    this._fwd = new THREE.Vector3(0, 0, 1);
  }

  setWorld(w) {
    this.world = w;
  }

  update(dt, rateAt = null) {
    const w = this.world;
    this.t += dt;
    for (const s of this.shells) s.visible = false;
    this.rounds.count = this.globes.count = 0;
    this.drops.geometry.setDrawRange(0, 0);
    this.streaks.geometry.setDrawRange(0, 0);
    this.trails.geometry.setDrawRange(0, 0);
    if (!w) return;
    const G = w.gravityZones, T = w.timeZones;
    let k = 0;
    const shell = (Z, time) => {
      if (k >= MAX_ZONES) return;
      const S = this.shells[k++];
      const P = Z.params;
      S.geometry = P.shape === 'sphere' ? this.sphere : this.box;
      S.position.set(Z.c[0], Z.c[1], Z.c[2]);
      const yaw = Math.atan2(-(Z.across?.[2] ?? 0), Z.across?.[0] ?? 1);
      S.rotation.set(0, yaw, 0);
      if (P.shape === 'sphere') S.scale.setScalar(P.width);
      else S.scale.set(P.width, P.height, P.depth);
      const U = S.material.uniforms;
      // (its volume, in its own frame: the shader undoes the turn)
      U.uCenter.value.set(Z.c[0], Z.c[1], Z.c[2]);
      U.uYaw.value = yaw;
      U.uSphere.value = P.shape === 'sphere' ? 1 : 0;
      if (P.shape === 'sphere') U.uHalf.value.setScalar(P.width / 2);
      else U.uHalf.value.set(P.width / 2, P.height / 2, P.depth / 2);
      U.uVol.value = time ? 0.3 : 0.4;
      U.uColor.value.copy(zoneColor(Z, time));
      U.uAlpha.value = (Z.fade ?? 1) * (time ? 0.9 : 0.7);
      U.uTime.value = this.t;
      // (the shimmer at the zone's own pace: crawling in a slow one, still in stasis, racing in a fast one)
      U.uSpeed.value = time ? Math.max(0.03, P.rate) : 1;
      S.visible = true;
    };
    if (G) for (const Z of G) shell(Z, false);
    if (T) for (const Z of T) shell(Z, true);
    // the rounds crawling
    let n = 0;
    for (const g of w.projectiles ?? []) {
      if (g.type !== 'round' || n >= MAX_ROUNDS) continue;
      this._v.set(g.v[0], g.v[1], g.v[2]).normalize();
      this._q.setFromUnitVectors(this._fwd, this._v);
      this._m.compose(this._p.set(g.p[0], g.p[1], g.p[2]), this._q, this._s.set(1, 1, 1));
      this.rounds.setMatrixAt(n++, this._m);
    }
    this.rounds.count = n;
    if (n) this.rounds.instanceMatrix.needsUpdate = true;
    // the globes
    n = 0;
    for (const b of w.globes ?? []) {
      if (n >= MAX_GLOBES) break;
      const wob = 1 + 0.12 * Math.sin(this.t * 5 + n);
      this._m.compose(this._p.set(b.p[0], b.p[1], b.p[2]), this._q.identity(), this._s.set(b.r * wob, b.r / wob, b.r * wob));
      this.globes.setMatrixAt(n++, this._m);
    }
    this.globes.count = n;
    if (n) this.globes.instanceMatrix.needsUpdate = true;
    // the drops
    n = 0;
    const SP = this.streakPos;
    for (const d of w.waterDrops ?? []) {
      if (n >= MAX_DROPS) break;
      this.dropPos.set(d.p, n * 3);
      const v = d.v, sp = Math.hypot(v[0], v[1], v[2]);
      const k = sp > 1e-3 ? Math.min(STREAK, STREAK_MAX / sp) : 0;
      const o = n * 6;
      SP[o] = d.p[0];
      SP[o + 1] = d.p[1];
      SP[o + 2] = d.p[2];
      SP[o + 3] = d.p[0] - v[0] * k;
      SP[o + 4] = d.p[1] - v[1] * k;
      SP[o + 5] = d.p[2] - v[2] * k;
      n++;
    }
    if (n) {
      this.drops.geometry.attributes.position.needsUpdate = true;
      this.drops.geometry.setDrawRange(0, n);
      this.streaks.geometry.attributes.position.needsUpdate = true;
      this.streaks.geometry.setDrawRange(0, n * 2);
    }
    // the trails of what moves in a fast zone
    if (T && rateAt) {
      let s = 0;
      const warm = [1, 0.6, 0.25];
      const track = (obj, p) => {
        if (s >= MAX_TRAILS) return;
        const r = rateAt(p);
        let H = this.hist.get(obj);
        if (r <= 1.2) {
          if (H) this.hist.delete(obj);
          return;
        }
        if (!H) this.hist.set(obj, (H = []));
        H.unshift([p[0], p[1], p[2]]);
        if (H.length > TRAIL_N) H.length = TRAIL_N;
        for (let i = 0; i + 1 < H.length; i++) {
          const o = (s * (TRAIL_N - 1) + i) * 6;
          this.trailPos.set(H[i], o);
          this.trailPos.set(H[i + 1], o + 3);
          const f = 1 - i / TRAIL_N;
          for (let c = 0; c < 3; c++) (this.trailCol[o + c] = warm[c] * f), (this.trailCol[o + 3 + c] = warm[c] * f * 0.8);
        }
        for (let i = Math.max(0, H.length - 1); i < TRAIL_N - 1; i++) this.trailPos.fill(0, (s * (TRAIL_N - 1) + i) * 6, (s * (TRAIL_N - 1) + i) * 6 + 6), this.trailCol.fill(0, (s * (TRAIL_N - 1) + i) * 6, (s * (TRAIL_N - 1) + i) * 6 + 6);
        s++;
      };
      for (const e of w.enemies ?? []) if (e.p && !e.dead) track(e, [e.p[0], e.p[1] + 1, e.p[2]]);
      for (const g of w.projectiles ?? []) if (!g.resting) track(g, g.p);
      for (const q of w.debris ?? []) track(q, q.p);
      if (s) {
        this.trails.geometry.attributes.position.needsUpdate = true;
        this.trails.geometry.attributes.color.needsUpdate = true;
        this.trails.geometry.setDrawRange(0, s * (TRAIL_N - 1) * 2);
      }
    }
  }
}
