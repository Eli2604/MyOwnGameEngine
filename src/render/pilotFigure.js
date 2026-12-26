import * as THREE from 'three';
import { drawsFrom, objectModel } from './objectFiles.js';

/**
 * A jet pilot: a soldier in a flight suit, helmet with visor, life vest and harness, with joints
 * (shoulders, elbows, hips, knees, the whole body) posed and blended by name: seated in the
 * cockpit, ejecting, tumbling away from the seat, hanging in the harness, pulling a toggle to steer
 * left or right, flaring with both, the parachute landing fall (a roll), standing, walking, afloat
 * in the life vest. With it the seat and the parachute (canopy, risers and toggle lines), which
 * inflates (setInflate); near the eye its canopy is the parachute's cloth net (sim/parachute.js, FEAT-2: drawCanopy
 * draws its whole panels and its lines where the simulation has them). Light enough for a flight of eight. Frame: facing +x, up +y, origin at
 * the seat of the pants (the pelvis).
 *
 *   const f = new PilotFigure();
 *   f.setPose('steerLeft'); f.setInflate(1); f.update(dt);
 */
const D = Math.PI / 180;
/** Joint angles per pose: shoulders [raise sideways, swing forward], elbows, hips (forward), knees, body [roll, pitch]. */
export const PILOT_POSES = {
  seated: { sh: [10, 40], el: 50, hip: 85, knee: 85, body: [0, 0] },
  eject: { sh: [5, 20], el: 70, hip: 95, knee: 100, body: [0, -5] },
  tumble: { sh: [70, 30], el: 20, hip: 40, knee: 30, body: [0, 0] },
  hang: { sh: [25, 165], el: 25, hip: 15, knee: 15, body: [0, 0] },
  steerLeft: { shL: [20, 60], shR: [25, 165], elL: 60, elR: 25, hip: 15, knee: 15, body: [-12, 0] },
  steerRight: { shL: [25, 165], shR: [20, 60], elL: 25, elR: 60, hip: 15, knee: 15, body: [12, 0] },
  flare: { sh: [15, 15], el: 40, hip: 35, knee: 40, body: [0, -8] },
  plf: { sh: [40, 70], el: 80, hip: 70, knee: 90, body: [80, 25] },
  stand: { sh: [8, 0], el: 10, hip: 0, knee: 0, body: [0, 0] },
  walk: { sh: [8, 0], el: 20, hip: 0, knee: 10, body: [0, 4], walk: true },
  crouch: { sh: [10, 30], el: 60, hip: 80, knee: 120, body: [0, 15] },
  float: { sh: [60, 20], el: 20, hip: 30, knee: 20, body: [0, -55] },
};

/**
 * His shapes are a library file (WP-L): creatures/humans/jet-pilot, made by git e0001b44:scripts/makeRenderFiles.mjs from the code
 * that built him here (git e0001b44:scripts/renderFiles/pilotFigure.mjs): a piece a part, on the pivots posed here (pelvis,
 * shoulderL/R, elbowL/R, hipL/R, kneeL/R, head, vest; the seat, the chute and its dome). Drawn in his own materials
 * (the suit's colour each figure's). main.js reads the file before a scene opens (render/objectFiles.js drawsFrom).
 */
export const PILOT_OBJECT = 'creatures/humans/jet-pilot';
drawsFrom(PILOT_OBJECT);

export class PilotFigure {
  constructor({ suit = 0x5d6b4a, seat = true } = {}) {
    const g = (this.group = new THREE.Group());
    const M = (this.model = objectModel(PILOT_OBJECT));
    if (!M) throw new Error(`PilotFigure: ${PILOT_OBJECT}'s files are not read yet (render/objectFiles.js loadObjectFiles)`);
    g.add(M.group);
    const suitM = new THREE.MeshStandardMaterial({ color: suit, roughness: 0.85 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x23262a, roughness: 0.7 });
    const helmetM = new THREE.MeshStandardMaterial({ color: 0xe8e6de, roughness: 0.35 });
    const visorM = new THREE.MeshStandardMaterial({ color: 0x302010, metalness: 0.8, roughness: 0.15 });
    const vestM = new THREE.MeshStandardMaterial({ color: 0xe6c21a, roughness: 0.6 });
    const packM = new THREE.MeshStandardMaterial({ color: 0x3a3f1c });
    const canopyM = (this.canopyM = new THREE.MeshStandardMaterial({ color: 0xf07a1e, roughness: 0.8, side: THREE.DoubleSide }));
    // (each piece in his own material: the file's geometry, shared, never disposed)
    const LOOK = { Torso: suitM, Harness: dark, Vest: vestM, Helmet: helmetM, Visor: visorM, Seat: dark, 'Seat pack': packM, Canopy: canopyM, 'Boot L': dark, 'Boot R': dark };
    for (const p of M.pieces.keys())
      for (const m of M.meshesOf(p)) {
        m.material = LOOK[p] ?? suitM;
        m.castShadow = true;
        m.receiveShadow = false;
      }
    const N = (n) => M.nodes.get(n);
    // torso, harness, vest, head; arms and legs: a joint each (j), the limb's lower half on its own (k)
    this.body = N('pelvis');
    this.vest = N('vest');
    this.head = N('head');
    this.armL = { j: N('shoulderL'), k: N('elbowL') };
    this.armR = { j: N('shoulderR'), k: N('elbowR') };
    this.legL = { j: N('hipL'), k: N('kneeL') };
    this.legR = { j: N('hipR'), k: N('kneeR') };
    // the ejection seat
    this.seat = N('seat');
    this.seat.visible = seat;
    // the parachute: canopy (inflating), risers to the shoulders, toggle lines to the hands
    this.chute = N('chute');
    this.dome = N('dome');
    this.dome.scale.set(1, 0.55, 1);
    const pts = [];
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      pts.push(0, 0.62, Math.sign(Math.sin(a)) * 0.2, Math.cos(a) * 2.9, 5.0, Math.sin(a) * 2.9);
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.risers = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x2a2a2a }));
    this.chute.add(this.risers);
    this.chute.visible = false;
    this.inflate = 0;
    this.cur = { ...this.flat(PILOT_POSES.seated) };
    this.want = this.cur;
    this.pose = 'seated';
    this.t = 0;
  }

  flat(P) {
    return {
      shL: P.shL ?? P.sh, shR: P.shR ?? P.sh, elL: P.elL ?? P.el, elR: P.elR ?? P.el,
      hip: P.hip, knee: P.knee, body: P.body, walk: P.walk ? 1 : 0,
    };
  }

  setPose(name) {
    if (!PILOT_POSES[name] || name === this.pose) return;
    this.pose = name;
    this.want = this.flat(PILOT_POSES[name]);
  }

  /** The canopy filling: 0 packed … 1 open. */
  setInflate(x) {
    this.inflate = x;
    this.chute.visible = x > 0.01;
    const s = 0.15 + 0.85 * x;
    this.dome.scale.set(s, 0.55 * (0.4 + 0.6 * x), s);
    this.dome.position.y = 1.5 + 1.8 * x;
    this.risers.scale.set(s, 0.4 + 0.6 * x, s);
  }

  /**
   * The parachute as the simulation has it (sim/ejection.js Chute c): near, its net's whole panels and its
   * lines (in his frame: the group at c.p turned to c.heading); far, the filled dome (setInflate).
   */
  drawCanopy(c) {
    const D = c?.open || c?.down ? c.canopy?.drawn?.() : null;
    if (!D) {
      if (this.net) this.net.mesh.visible = this.net.lines.visible = false;
      this.dome.visible = true;
      this.risers.visible = true;
      this.setInflate(c?.open ? c.inflate : 0);
      return;
    }
    if (!this.net) {
      const mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.canopyM);
      mesh.frustumCulled = false;
      const lines = new THREE.LineSegments(new THREE.BufferGeometry(), this.risers.material);
      lines.frustumCulled = false;
      this.group.add(mesh, lines);
      this.net = { mesh, lines };
    }
    this.chute.visible = true;
    this.dome.visible = false;
    this.risers.visible = false;
    const { x, quads, segs } = D;
    const ch = Math.cos(c.heading), sh = Math.sin(c.heading);
    const P = c.p;
    // (the simulation's frame to his: less his place there, turned back by his heading)
    const loc = (k, out, o) => {
      const dx = x[k * 3] - P[0], dy = x[k * 3 + 1] - P[1], dz = x[k * 3 + 2] - P[2];
      out[o] = dx * ch - dz * sh;
      out[o + 1] = dy;
      out[o + 2] = dx * sh + dz * ch;
    };
    const tri = new Float32Array((quads.length / 4) * 18);
    for (let q = 0, o = 0; q < quads.length; q += 4) for (const k of [0, 1, 2, 1, 3, 2]) (loc(quads[q + k], tri, o), (o += 3));
    const lin = new Float32Array(segs.length * 3);
    for (let q = 0; q < segs.length; q++) loc(segs[q], lin, q * 3);
    const set = (obj, arr, normals) => {
      const g = obj.geometry;
      const a = g.getAttribute('position');
      if (!a || a.array.length !== arr.length) g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      else (a.array.set(arr), (a.needsUpdate = true));
      if (normals) g.computeVertexNormals();
      g.computeBoundingSphere();
      obj.visible = true;
    };
    set(this.net.mesh, tri, true);
    set(this.net.lines, lin, false);
  }

  update(dt) {
    this.t += dt;
    const k = Math.min(1, dt * 7);
    const c = this.cur;
    const w = this.want;
    const lerp2 = (a, b) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
    this.cur = {
      shL: lerp2(c.shL, w.shL), shR: lerp2(c.shR, w.shR), elL: c.elL + (w.elL - c.elL) * k, elR: c.elR + (w.elR - c.elR) * k,
      hip: c.hip + (w.hip - c.hip) * k, knee: c.knee + (w.knee - c.knee) * k, body: lerp2(c.body, w.body), walk: c.walk + (w.walk - c.walk) * k,
    };
    const p = this.cur;
    const sw = p.walk * Math.sin(this.t * 7) * 30;
    this.armL.j.rotation.set(p.shL[0] * D, 0, (p.shL[1] - sw) * D);
    this.armR.j.rotation.set(-p.shR[0] * D, 0, (p.shR[1] + sw) * D);
    this.armL.k.rotation.z = p.elL * D;
    this.armR.k.rotation.z = p.elR * D;
    this.legL.j.rotation.z = (p.hip + sw) * D;
    this.legR.j.rotation.z = (p.hip - sw) * D;
    this.legL.k.rotation.z = -(p.knee + Math.max(0, -sw)) * D;
    this.legR.k.rotation.z = -(p.knee + Math.max(0, sw)) * D;
    // tumbling away from the seat: the whole body turns over
    const tumble = this.pose === 'tumble' ? this.t * 4 : 0;
    this.body.rotation.set(p.body[0] * D, 0, p.body[1] * D + tumble);
    this.vest.scale.setScalar(this.pose === 'float' ? 1.6 : 0.8);
  }
}
