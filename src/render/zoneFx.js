import * as THREE from 'three';

/**
 * What the gravity and time zones look like (sim/gravity.js, sim/timeZones.js; the spells',
 * ai/zoneMagic.js), and the water that flies and floats in them (sim/zoneWater.js):
 *  - each zone's edge: a shell shimmering (a fresnel rim, ripples running over it), its inside
 *    faintly tinted: gravity violet, slow time blue (deeper the slower; stasis a pale ice cyan),
 *    fast time warm; a spell's zone as strong as its fade;
 *  - trails behind what moves fast inside a fast zone (the men, the projectiles, the drops);
 *  - the rounds crawling through a slow zone (sim/explosions.js 'round'): a bright slug with its
 *    wake, seen;
 *  - the fountains' drops (points) and the drifting globes of water (wobbling spheres).
 * Nothing is drawn, nor looked at, when the world has none of it.
 */
const MAX_ZONES = 12, MAX_ROUNDS = 48, MAX_GLOBES = 96, MAX_DROPS = 1000, MAX_TRAILS = 64, TRAIL_N = 10;

const shellVert = /* glsl */ `
  varying vec3 vN; varying vec3 vV; varying vec3 vP;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vP = position;
    vN = normalize(mat3(modelMatrix) * normal);
    vV = normalize(cameraPosition - wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`;
const shellFrag = /* glsl */ `
  uniform vec3 uColor; uniform float uAlpha; uniform float uTime; uniform float uSpeed;
  varying vec3 vN; varying vec3 vV; varying vec3 vP;
  void main() {
    float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
    float rim = pow(f, 2.5);
    float rip = 0.5 + 0.5 * sin(vP.y * 9.0 + vP.x * 5.0 - uTime * uSpeed * 3.0) * sin(vP.z * 7.0 + uTime * uSpeed * 2.0);
    float a = uAlpha * (0.05 + rim * (0.55 + 0.45 * rip));
    gl_FragColor = vec4(uColor * (0.6 + 0.8 * rim), a);
  }`;

/** A zone's colour: gravity violet; time: slow blue (stasis ice), fast warm. */
export function zoneColor(Z, time) {
  if (!time) return new THREE.Color(0x9c7cff);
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
      const mat = new THREE.ShaderMaterial({ vertexShader: shellVert, fragmentShader: shellFrag, uniforms: { uColor: { value: new THREE.Color() }, uAlpha: { value: 0 }, uTime: { value: 0 }, uSpeed: { value: 1 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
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
    this.rounds.frustumCulled = false;
    // the globes of water
    this.globes = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshPhysicalMaterial({ color: 0xbfe6ff, roughness: 0.05, metalness: 0, transmission: 0.85, thickness: 0.3, transparent: true, opacity: 0.75, ior: 1.33 }), MAX_GLOBES);
    this.globes.count = 0;
    this.globes.frustumCulled = false;
    // the fountains' drops
    this.dropPos = new Float32Array(MAX_DROPS * 3);
    const dg = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(this.dropPos, 3));
    this.drops = new THREE.Points(dg, new THREE.PointsMaterial({ color: 0xd8efff, size: 0.05, transparent: true, opacity: 0.8, depthWrite: false }));
    this.drops.frustumCulled = false;
    // the trails in the fast zones
    this.trailPos = new Float32Array(MAX_TRAILS * (TRAIL_N - 1) * 6);
    this.trailCol = new Float32Array(MAX_TRAILS * (TRAIL_N - 1) * 6);
    const tg = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(this.trailPos, 3)).setAttribute('color', new THREE.BufferAttribute(this.trailCol, 3));
    this.trails = new THREE.LineSegments(tg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.trails.frustumCulled = false;
    this.root.add(this.rounds, this.globes, this.drops, this.trails);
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
      S.rotation.set(0, Math.atan2(-(Z.across?.[2] ?? 0), Z.across?.[0] ?? 1), 0);
      if (P.shape === 'sphere') S.scale.setScalar(P.width);
      else S.scale.set(P.width, P.height, P.depth);
      const U = S.material.uniforms;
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
    for (const d of w.waterDrops ?? []) {
      if (n >= MAX_DROPS) break;
      this.dropPos.set(d.p, n * 3);
      n++;
    }
    if (n) {
      this.drops.geometry.attributes.position.needsUpdate = true;
      this.drops.geometry.setDrawRange(0, n);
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
