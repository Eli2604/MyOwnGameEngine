import * as THREE from 'three';
import { MATERIALS } from '../sim/materials.js';
import { hailstone } from '../sim/ballistics.js';

/**
 * Hail falling round the eye (PLAN3 phase BQ; sim/hail.js): white ice pellets and stones at their
 * terminal velocity (sim/ballistics.js hailstone), drifting with the wind, striking whatever is
 * at the top of their column (a roof, a car, a crown, the ground): they bounce (off a hard face
 * a third of their speed back, off turf and soil hardly), skitter, roll to a stop and are taken
 * into the white layer the snow field draws (render/snow.js). A pool of instances (one draw
 * call), as many as the hail near the eye asks for (stones/m²/s × the area × their fall time),
 * at most `max`; what the stones did there (a pane broken, a tile cracked, ice bursting) is the
 * impact effects' (render/impactFx.js, 'hailImpact' events).
 */
const R = 14; // m round the eye
const TOP = 14; // m over the ground they appear at
const HARD = new Set(['steel', 'metal', 'concrete', 'stone', 'brick', 'glass', 'tiles', 'ceramic', 'deckSteel', 'aluminium', 'basalt', 'bedrock', 'hillRock', 'ashlar']);
export class HailRenderer {
  constructor(parent, max = 1500) {
    this.max = max;
    const geo = new THREE.IcosahedronGeometry(1, 1);
    const mat = new THREE.MeshStandardMaterial({ color: 0xeef4f8, roughness: 0.35, metalness: 0, transparent: true, opacity: 0.92 });
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.castShadow = false;
    parent.add(this.mesh);
    this.s = []; // { p, v, r, bounces, rest }
    this.acc = 0;
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.sc = new THREE.Vector3();
    this.pv = new THREE.Vector3();
  }

  /** The column's top surface at (x, z) and what it is (the snow's layer on it counted). */
  surface(w, x, z) {
    const h = w.h;
    const cx = Math.floor(x / h), cz = Math.floor(z / h);
    if (cx < 0 || cz < 0 || cx >= w.nx || cz >= w.nz) return [w.sea ? w.sea.level : 0, null];
    const y = w.colTop?.[cx + w.nx * cz] ?? -1;
    if (y < 0) return [0, null];
    return [(y + 1) * h, MATERIALS[w.mat[w.idx(cx, y, cz)]]?.name ?? null];
  }

  update(dt, w, weather, eye) {
    const H = w?.hailNow;
    const rate = H ? Math.max(H.rate, H.max ?? 0) : 0;
    dt = Math.min(dt, 0.05);
    if (!w || !eye || (!rate && !this.s.length)) {
      this.mesh.count = 0;
      this.mesh.visible = false;
      return;
    }
    const st = hailstone(H?.size ?? 0.01);
    // how many to make: the flux over the disc round the eye, as many as are seen
    if (rate > 0) {
      const flux = rate / 3600 / st.m; // stones/m²/s
      const want = Math.min(this.max * 0.9, flux * Math.PI * R * R * (TOP / st.v + 1.2));
      const per = want / (TOP / st.v + 1.2); // a second
      this.acc += per * dt;
      const wind = [Math.cos(((weather?.windDir ?? 0) * Math.PI) / 180) * (weather?.windSpeed ?? 0) * 0.6, Math.sin(((weather?.windDir ?? 0) * Math.PI) / 180) * (weather?.windSpeed ?? 0) * 0.6];
      while (this.acc >= 1 && this.s.length < this.max) {
        this.acc -= 1;
        const a = Math.random() * Math.PI * 2, d = R * Math.sqrt(Math.random());
        const x = eye[0] + Math.cos(a) * d, z = eye[2] + Math.sin(a) * d;
        const [g] = this.surface(w, x, z);
        // (sizes spread round the weather's: hail comes in a range)
        const r = (st.D / 2) * (0.6 + 0.6 * Math.random());
        this.s.push({ p: [x, Math.max(g, eye[1] - 2) + TOP * (0.3 + 0.7 * Math.random()), z], v: [wind[0], -st.v * (0.9 + 0.2 * Math.random()), wind[1]], r, bounces: 0, rest: 0 });
      }
      if (this.acc > 1) this.acc = 1;
    }
    const keep = [];
    for (const s of this.s) {
      if (s.rest > 0) {
        // lying: rolling to a stop, then gone into the layer
        s.rest -= dt;
        s.v[0] *= Math.exp(-4 * dt);
        s.v[2] *= Math.exp(-4 * dt);
        s.p[0] += s.v[0] * dt;
        s.p[2] += s.v[2] * dt;
        if (s.rest > 0) keep.push(s);
        continue;
      }
      s.v[1] -= 9.81 * dt * (s.bounces ? 1 : 0); // (falling at its terminal velocity until it first strikes)
      s.p[0] += s.v[0] * dt;
      s.p[1] += s.v[1] * dt;
      s.p[2] += s.v[2] * dt;
      const [g, name] = this.surface(w, s.p[0], s.p[2]);
      if (s.p[1] - s.r <= g) {
        s.p[1] = g + s.r;
        const hard = HARD.has(name);
        const e = name === 'leaves' || name === 'needles' ? 0.05 : hard ? 0.38 : name === 'water' ? 0 : 0.14;
        if (name === 'water' || s.bounces >= 2 || Math.abs(s.v[1]) * e < 0.4) {
          s.rest = name === 'water' ? 0 : 0.6 + Math.random() * 0.8;
          s.v[1] = 0;
          s.v[0] = (Math.random() - 0.5) * 0.8;
          s.v[2] = (Math.random() - 0.5) * 0.8;
        } else {
          const sp = Math.abs(s.v[1]) * e;
          s.v[1] = sp;
          s.v[0] = s.v[0] * 0.5 + (Math.random() - 0.5) * sp * 0.8;
          s.v[2] = s.v[2] * 0.5 + (Math.random() - 0.5) * sp * 0.8;
          s.bounces++;
        }
      }
      if (s.rest > 0 || (s.p[1] > -5 && Math.hypot(s.p[0] - eye[0], s.p[2] - eye[2]) < R * 1.3)) keep.push(s);
    }
    this.s = keep;
    const n = Math.min(this.max, keep.length);
    for (let k = 0; k < n; k++) {
      const s = keep[k];
      // (a falling stone a little drawn out by its speed: the eye's blur)
      const stretch = s.rest > 0 ? 1 : 1 + Math.min(2.5, Math.abs(s.v[1]) * 0.02);
      this.sc.set(s.r, s.r * stretch, s.r);
      this.pv.set(s.p[0], s.p[1], s.p[2]);
      this.m.compose(this.pv, this.q, this.sc);
      this.mesh.setMatrixAt(k, this.m);
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceMatrix.clearUpdateRanges?.();
    this.mesh.instanceMatrix.addUpdateRange?.(0, n * 16);
  }
}
