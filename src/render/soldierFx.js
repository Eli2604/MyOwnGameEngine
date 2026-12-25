import * as THREE from 'three';
import { cullDynamic } from './culling.js';
import { fxOf } from './quality.js';
import { FLARE } from '../sim/signalFlares.js';
import { RigPointLight } from './lightRig.js';
import { particlesFor } from './particles.js';
import { mat } from './materials.js';
import LG from '../files/rules/laserGlow.json' with { type: 'json' };

/**
 * The soldiers' kit that shows (drawn only; the logic is theirs):
 *
 *  - A laser designator's beam and dot (ai/laserMark.js: w.lasers: { from, to, until, on }). Never a
 *    hard line, in any weather (FEAT-268 (8)): where the air holds something to scatter it (smoke,
 *    dust, fog, rain, haze) the beam is a soft glow, bright on its line and fading to nothing at its
 *    edges, drifting through the light like dust in a sunbeam (patches carried through it: beamMotes),
 *    its strength by the air's particles (beamScatter); in clear air nothing of it shows. The dot is
 *    always there: a small hot point on the target, kept big enough to see from far off, with a glow
 *    round it (and a red light on what it lies on, at the higher tiers). Its numbers:
 *    src/files/rules/laserGlow.json.
 *  - Signal and illumination flares (sim/signalFlares.js: w.signalFlares): the star (red, green,
 *    white) with its glow, the smoke it trails, sparks falling off it, its small parachute over
 *    it as it comes down, and its light on the scene: a point light that moves with it, coloured
 *    as the star (the nearest ones lit: how many by the tier), flickering as a flare does.
 *  - Glass breakers set on panes (ai/windowEntry.js: w.glassBreakers): a small dark puck with a
 *    red lamp that blinks faster and faster, and a flash as it fires.
 *
 * Quality (render/quality.js FX_TIERS, by the view's preset): the samples along a beam, whether
 * it has its halo and its dot a light; how many flares light the scene, the length of their
 * smoke trails, their sparks. The lights are made only when first needed (a new light is another
 * shader program for every lit material: not paid for in a scene with no flare in it).
 */
const X = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), D = new THREE.Vector3(), C = new THREE.Vector3();
const MAX_BEAMS = 4, MAX_SEG = 48, MAX_FLARES = 6, MAX_TRAIL = 96, MAX_SPARKS = 240;
/** The laser's glow's numbers (src/files/rules/laserGlow.json). */
export const LASER_GLOW = LG;
const clamp01 = (v) => Math.min(1, Math.max(0, v));
/**
 * How bright a laser's glow shows at a point of it for what is in the air (0: none, only the dot is seen):
 * fog (0..1: haze from LG.air.hazeFrom on, a thick fog most), smoke there (0..1), rain (the weather's rate), dust (0..1).
 */
export function beamScatter(fog = 0, smoke = 0, rain = 0, dust = 0) {
  const a = LG.air;
  const haze = clamp01((fog - a.hazeFrom) / (1 - a.hazeFrom));
  return Math.min(a.most, a.fog * haze + Math.min(a.rainMost, a.rain * Math.max(0, rain)) + a.dust * clamp01(dust) + a.smoke * clamp01(smoke));
}
/**
 * The dust drifting through the light at a point (x, y, z) at time t: between 1 - contrast and 1 (patches of
 * LG.motes.size carried by its drift; with fine, a smaller grain over them).
 */
export function beamMotes(x, y, z, t, fine = false) {
  const M = LG.motes, f = (Math.PI * 2) / M.size, d = M.drift * f * t;
  const n = Math.sin(x * f + d) * Math.sin(y * f * 1.31 - d * 0.7) * Math.sin(z * f * 0.87 + d * 1.13);
  let m = 0.5 + 0.5 * n;
  if (fine) m = m * (1 - M.fine) + M.fine * (0.5 + 0.5 * Math.sin(x * f * 3.7 - d * 2.1) * Math.sin(z * f * 4.1 + y * f * 2.3 + d * 1.7));
  return 1 - M.contrast + M.contrast * m;
}

/** A ribbon three across (its edges dark, its middle lit: soft, no hard line), additive. */
function ribbon() {
  const g = new THREE.BufferGeometry();
  const n = MAX_BEAMS * (MAX_SEG + 1) * 3;
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  const idx = [];
  for (let b = 0; b < MAX_BEAMS; b++)
    for (let s = 0; s < MAX_SEG; s++) {
      const o = (b * (MAX_SEG + 1) + s) * 3;
      for (const e of [0, 1]) idx.push(o + e, o + e + 1, o + e + 3, o + e + 1, o + e + 4, o + e + 3);
    }
  g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false }));
  cullDynamic(m);
  m.renderOrder = 6;
  return m;
}
/** A soft round glow (a sprite: bright in the middle, fading to nothing at its edge), additive. */
let glowTex = null;
function glowSprite() {
  if (!glowTex) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.18, 'rgba(255,255,255,0.55)');
    gr.addColorStop(0.5, 'rgba(255,255,255,0.12)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    glowTex = new THREE.CanvasTexture(c);
  }
  return new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }));
}
const glow = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });

export class SoldierFx {
  constructor(parent) {
    this.root = new THREE.Group();
    parent.add(this.root);
    this.world = null;
    this.sim = null;
    this.fx = fxOf(null);
    // the beams: a soft glow each (no hard core)
    this.glow = ribbon();
    this.root.add(this.glow);
    const ball = new THREE.SphereGeometry(1, 12, 8);
    this.dots = Array.from({ length: MAX_BEAMS }, () => {
      const g = new THREE.Group();
      const hot = new THREE.Mesh(ball, new THREE.MeshBasicMaterial({ color: 0xffd0c8, fog: false, toneMapped: false }));
      const halo = new THREE.Mesh(ball, glow(0xff2010, 0.5));
      g.add(hot, halo);
      g.visible = false;
      this.root.add(g);
      return { g, hot, halo };
    });
    this.dotLight = null;
    // the flares
    const canopy = new THREE.SphereGeometry(1, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2);
    this.flares = Array.from({ length: MAX_FLARES }, () => {
      const g = new THREE.Group();
      const star = new THREE.Mesh(ball, new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false, toneMapped: false }));
      const h1 = glowSprite();
      const h2 = glowSprite();
      const chute = new THREE.Mesh(canopy, mat('canvas', { color: 0xe8e4d8, rough: 0.9, side: THREE.DoubleSide, maps: false }));
      const lines = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(4 * 6), 3)), new THREE.LineBasicMaterial({ color: 0x9a968c }));
      const tg = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_TRAIL * 3), 3));
      const trail = new THREE.Line(tg, new THREE.LineBasicMaterial({ color: 0xcfcac0, transparent: true, opacity: 0.5 }));
      cullDynamic(trail), cullDynamic(lines);
      g.add(star, h1, h2, chute, lines);
      g.visible = trail.visible = false;
      this.root.add(g, trail);
      return { g, star, h1, h2, chute, lines, trail, pts: [], of: null, lastT: 0 };
    });
    this.flareLights = [];
    const sg = new THREE.BufferGeometry();
    this.spos = new Float32Array(MAX_SPARKS * 3);
    this.scol = new Float32Array(MAX_SPARKS * 3);
    sg.setAttribute('position', new THREE.BufferAttribute(this.spos, 3));
    sg.setAttribute('color', new THREE.BufferAttribute(this.scol, 3));
    this.sparks = new THREE.Points(sg, new THREE.PointsMaterial({ size: 0.09, vertexColors: true, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    cullDynamic(this.sparks);
    this.sparks.visible = false;
    this.root.add(this.sparks);
    this.sparkList = [];
    // the glass breakers
    this.breakers = new Map();
    this.puckGeo = new THREE.CylinderGeometry(0.045, 0.05, 0.03, 12).rotateX(Math.PI / 2);
    this.puckMat = mat('gunmetal', { color: 0x24262a, rough: 0.6, metal: 0.4 });
    this.ledGeo = new THREE.SphereGeometry(0.008, 6, 4);
  }

  setWorld(world, sim = null) {
    this.world = world;
    this.sim = sim;
    for (const F of this.flares) (F.of = null), (F.pts.length = 0), (F.g.visible = F.trail.visible = false);
    for (const [, b] of this.breakers) this.root.remove(b.g);
    this.breakers.clear();
    this.sparkList.length = 0;
  }
  /** The view's quality preset (render/view.js setQuality). */
  setQuality(preset) {
    this.fx = fxOf(preset);
  }

  /** The smoke in the air at p (0..1 of a thick cloud), for the beam passing through it. */
  smokeAt(p) {
    const w = this.world;
    if (!w?.smoke || !w.ah || !w.airIdx) return 0;
    const ax = Math.floor(p.x / w.ah), ay = Math.floor(p.y / w.ah), az = Math.floor(p.z / w.ah);
    if (ax < 0 || ay < 0 || az < 0 || ax >= w.anx || ay >= w.any || az >= w.anz) return 0;
    return Math.min(1, ((8700 * w.smoke[w.airIdx(ax, ay, az)]) / w.ah ** 3) * 0.6);
  }

  /**
   * Every frame. env: { camera, dark (the scene is dark), light (0..1 daylight), fog (0..1), rain
   * (0..1) }: what scatters a beam and how bright a flare looks against the sky.
   */
  update(dt, time, env = {}) {
    const w = this.world;
    if (!w) return;
    const cam = env.camera;
    const now = w.time ?? 0;
    this.beams(w, now, time, cam, env);
    this.stars(w, now, time, dt, cam, env);
    this.pucks(w, now, time);
  }

  beams(w, now, time, cam, env) {
    const fx = this.fx;
    const L = (w.lasers ?? []).filter((q) => now < q.until && q.on !== false).slice(0, MAX_BEAMS);
    this.glow.visible = false;
    for (const d of this.dots) d.g.visible = false;
    if (this.dotLight) this.dotLight.intensity = 0;
    if (!L.length || !cam) return;
    const seg = Math.min(MAX_SEG, fx.beamSeg);
    const Wd = LG.width, Dt = LG.dot, [cr, cg, cb] = LG.colour;
    const fog = env.fog ?? 0, rain = env.rain ?? 0, dust = env.dust ?? 0;
    // (the dot's glow by the dark round it)
    const night = env.dark ? 1 : 1 - Math.min(1, Math.max(0, (env.light ?? 1) * 1.4));
    let seen = 0;
    const P = this.glow.geometry.attributes.position.array, Col = this.glow.geometry.attributes.color.array;
    L.forEach((q, b) => {
      A.set(q.from[0], q.from[1], q.from[2]);
      B.set(q.to[0], q.to[1], q.to[2]);
      D.subVectors(B, A);
      const len = D.length() || 1;
      for (let s = 0; s <= seg; s++) {
        const u = s / seg;
        X.copy(A).addScaledVector(D, u);
        // the glow's width across the line of sight, wider with distance so it does not vanish to less than a pixel
        C.subVectors(cam.position, X);
        const dist = C.length();
        C.cross(D).normalize();
        const sm = fx.beamSmoke ? this.smokeAt(X) : 0;
        // (the dust drifting through the light: patches carried along and across it)
        const k = beamScatter(fog, sm, rain, dust) * beamMotes(X.x, X.y, X.z, time, !!fx.beamShimmer);
        seen = Math.max(seen, k);
        const wd = Math.max(Wd.near, dist * Wd.perM) * (1 + Wd.smokeGrow * sm);
        const o = (b * (MAX_SEG + 1) + s) * 9;
        P[o] = X.x + C.x * wd; P[o + 1] = X.y + C.y * wd; P[o + 2] = X.z + C.z * wd;
        P[o + 3] = X.x; P[o + 4] = X.y; P[o + 5] = X.z;
        P[o + 6] = X.x - C.x * wd; P[o + 7] = X.y - C.y * wd; P[o + 8] = X.z - C.z * wd;
        Col[o] = Col[o + 1] = Col[o + 2] = Col[o + 6] = Col[o + 7] = Col[o + 8] = 0;
        Col[o + 3] = cr * k; Col[o + 4] = cg * k; Col[o + 5] = cb * k;
      }
      // (sections past the tier's count: folded onto the end)
      for (let s = seg + 1; s <= MAX_SEG; s++) {
        const o = (b * (MAX_SEG + 1) + s) * 9, e = (b * (MAX_SEG + 1) + seg) * 9;
        for (let i = 0; i < 9; i++) (P[o + i] = P[e + i]), (Col[o + i] = 0);
      }
      // the dot
      const dot = this.dots[b];
      const dc = cam.position.distanceTo(B);
      const r = Math.max(Dt.min, dc * Dt.perM) * (0.9 + 0.1 * Math.sin(time * 37 + b));
      dot.g.position.copy(B);
      dot.hot.scale.setScalar(r);
      dot.halo.scale.setScalar(r * (fx.beamHalo ? Dt.halo : Dt.haloLow));
      dot.halo.material.opacity = Dt.haloDay + (Dt.haloNight - Dt.haloDay) * night;
      dot.g.visible = true;
      if (b === 0 && fx.dotLight) {
        if (!this.dotLight) {
          this.dotLight = new RigPointLight(0xff1a0a, 0, 2.5, 2);
          this.root.add(this.dotLight);
        }
        // (a little towards the marker: on the face the dot lies on, not inside it)
        this.dotLight.position.copy(B).addScaledVector(D, -0.12 / len);
        this.dotLight.intensity = Dt.lightDay + (Dt.lightNight - Dt.lightDay) * night;
      }
    });
    for (let b = L.length; b < MAX_BEAMS; b++) {
      const o0 = b * (MAX_SEG + 1) * 9;
      Col.fill(0, o0, o0 + (MAX_SEG + 1) * 9);
    }
    this.glow.geometry.attributes.position.needsUpdate = true;
    this.glow.geometry.attributes.color.needsUpdate = true;
    this.glow.geometry.setDrawRange(0, L.length * MAX_SEG * 12);
    // (clear air: the dot alone)
    this.glow.visible = seen > LG.air.seen;
  }

  stars(w, now, time, dt, cam, env) {
    const fx = this.fx;
    const L = (w.signalFlares ?? []).filter((F) => !F.out).slice(-MAX_FLARES);
    // each flare its slot (kept while it lives: its trail is the slot's)
    for (const S of this.flares) if (S.of && !L.includes(S.of)) (S.of = null), (S.pts.length = 0), (S.g.visible = S.trail.visible = false);
    for (const F of L) if (!this.flares.some((S) => S.of === F)) {
      const S = this.flares.find((q) => !q.of);
      if (S) S.of = F;
    }
    for (const l of this.flareLights) l.intensity = 0;
    const night = env.dark ? 1 : 1 - Math.min(1, Math.max(0, (env.light ?? 1) * 1.4));
    // the burning ones that light the scene: the nearest to the camera first, as many as the tier has lights
    const lit = L.filter((F) => F.burning).sort((a, b) => (cam ? cam.position.distanceToSquared(X.set(...a.p)) - cam.position.distanceToSquared(A.set(...b.p)) : 0)).slice(0, fx.flareLights);
    for (const S of this.flares) {
      const F = S.of;
      if (!F) continue;
      const K = FLARE[F.kind] ?? FLARE.signal;
      const [r, g, b] = F.rgb ?? [1, 1, 1];
      S.g.position.set(F.p[0], F.p[1], F.p[2]);
      S.g.visible = true;
      const big = F.kind === 'illum' ? 1.6 : 1;
      // a flare sputters: quick flicker over a slower swell
      const fl = F.burning ? 0.82 + 0.12 * Math.sin(time * 41 + F.t0 * 7) + 0.06 * Math.sin(time * 13.7) : 0;
      const dist = cam ? cam.position.distanceTo(S.g.position) : 30;
      const sz = Math.max(0.07 * big, dist * 0.0035 * big);
      S.star.visible = S.h1.visible = S.h2.visible = F.burning;
      S.star.scale.setScalar(sz);
      S.star.material.color.setRGB(0.6 + 0.4 * r, 0.6 + 0.4 * g, 0.6 + 0.4 * b);
      S.h1.scale.setScalar(sz * 9 * fl);
      S.h1.material.opacity = 0.9;
      S.h1.material.color.setRGB(r, g, b);
      S.h2.scale.setScalar(sz * (22 + 30 * night) * fl);
      S.h2.material.color.setRGB(r, g, b);
      S.h2.material.opacity = 0.25 + 0.4 * night;
      // its parachute: over it once open, until it lies on the ground
      const open = F.chute && !F.landed && !F.struck;
      S.chute.visible = S.lines.visible = open;
      if (open) {
        const R = Math.max(0.28 * big, sz * 2.2), up = Math.max(0.9 * big, sz * 6);
        S.chute.position.set(0, up, 0);
        S.chute.scale.set(R, R * 0.7, R);
        const P = S.lines.geometry.attributes.position.array;
        for (let k = 0; k < 4; k++) {
          const a = (k / 4) * Math.PI * 2;
          P.set([0, 0.05, 0, Math.cos(a) * R, up, Math.sin(a) * R], k * 6);
        }
        S.lines.geometry.attributes.position.needsUpdate = true;
      }
      // its smoke: a line of where it has been, drifting off
      const n = Math.min(MAX_TRAIL, fx.flareTrail);
      if (F.burning && now - S.lastT > 0.12) {
        S.lastT = now;
        S.pts.push([F.p[0], F.p[1], F.p[2]]);
        if (S.pts.length > n) S.pts.shift();
      }
      const tp = S.trail.geometry.attributes.position.array;
      const wx = (w.windNow?.[0] ?? 0) * 0.02, wz = (w.windNow?.[1] ?? 0) * 0.02;
      S.pts.forEach((q, i) => {
        q[0] += wx + Math.sin(i * 1.7 + time * 0.6) * 0.002;
        q[1] += 0.004;
        q[2] += wz;
        tp.set(q, i * 3);
      });
      S.trail.geometry.setDrawRange(0, S.pts.length);
      S.trail.geometry.attributes.position.needsUpdate = true;
      S.trail.visible = S.pts.length > 1;
      S.trail.material.opacity = F.burning ? 0.5 : Math.max(0, 0.5 - (now - S.lastT) * 0.1);
      if (!F.burning && now - S.lastT > 5) S.pts.length = 0;
      // sparks dripping off it
      // (the one particle system's sparks where the view has one, tinted by the flare's colour: PLAN3 EB)
      const P = particlesFor(this.root);
      if (P && F.burning && fx.flareSparks > 0 && Math.random() < dt * fx.flareSparks * 0.5)
        P.emit('spark', { pos: F.p, vel: [(Math.random() - 0.5) * 1.2, -0.5 - Math.random(), (Math.random() - 0.5) * 1.2], life: 0.6 + Math.random() * 0.9, color: [r, g, b], accel: -4, drag: 0, size: 0.035, jitter: 0, lod: false });
      else if (F.burning && fx.flareSparks > 0 && this.sparkList.length < Math.min(MAX_SPARKS, fx.flareSparks) && Math.random() < dt * fx.flareSparks * 0.5)
        this.sparkList.push({ p: [F.p[0], F.p[1], F.p[2]], v: [(Math.random() - 0.5) * 1.2, -0.5 - Math.random(), (Math.random() - 0.5) * 1.2], life: 0.6 + Math.random() * 0.9, c: [r, g, b] });
      // its light
      const li = lit.indexOf(F);
      if (li >= 0) {
        while (this.flareLights.length <= li) {
          const l = new RigPointLight(0xffffff, 0, 100, 1.6);
          this.root.add(l);
          this.flareLights.push(l);
        }
        const l = this.flareLights[li];
        l.position.set(F.p[0], F.p[1] + 0.15, F.p[2]);
        l.color.setRGB(r, g, b);
        l.distance = K.range * 1.2;
        // (by day it adds little to the sun; at night it is the light)
        l.intensity = fl * (K.candela / 400) * (0.25 + 0.75 * night) * (fx.flareGain ?? 1);
      }
    }
    // the sparks
    let ns = 0;
    const d = Math.min(dt, 0.05);
    for (let k = this.sparkList.length - 1; k >= 0; k--) {
      const s = this.sparkList[k];
      s.life -= d;
      if (s.life <= 0) {
        this.sparkList.splice(k, 1);
        continue;
      }
      s.v[1] -= 4 * d;
      for (let i = 0; i < 3; i++) s.p[i] += s.v[i] * d;
      const f = Math.min(1, s.life * 2);
      this.spos.set(s.p, ns * 3);
      this.scol.set([s.c[0] * f, s.c[1] * f, s.c[2] * f], ns * 3);
      ns++;
    }
    this.sparks.geometry.setDrawRange(0, ns);
    this.sparks.geometry.attributes.position.needsUpdate = this.sparks.geometry.attributes.color.needsUpdate = true;
    this.sparks.visible = ns > 0;
  }

  pucks(w, now, time) {
    const L = w.glassBreakers ?? [];
    for (const d of L) {
      let b = this.breakers.get(d);
      if (!b) {
        const g = new THREE.Group();
        const puck = new THREE.Mesh(this.puckGeo, this.puckMat);
        const led = new THREE.Mesh(this.ledGeo, new THREE.MeshBasicMaterial({ color: 0xff2010, fog: false, toneMapped: false }));
        led.position.set(0.02, 0.02, 0.018);
        const flash = new THREE.Mesh(this.ledGeo, glow(0xcfe8ff, 0));
        g.add(puck, led, flash);
        g.position.set(d.p[0], d.p[1], d.p[2]);
        g.lookAt(d.p[0] + d.out[0], d.p[1], d.p[2] + d.out[2]);
        this.root.add(g);
        this.breakers.set(d, (b = { g, puck, led, flash }));
      }
      if (d.fired == null) {
        // armed: its lamp blinks, faster the longer it has been set
        const rate = 2 + Math.min(10, (now - d.t0) * 3);
        b.led.visible = Math.sin(time * rate * Math.PI) > 0;
      } else {
        // fired: a flash, and it falls with the glass (gone)
        const a = now - d.fired;
        b.puck.visible = b.led.visible = a < 0.05;
        b.flash.material.opacity = Math.max(0, 0.9 - a * 6);
        b.flash.scale.setScalar(1 + a * 220);
        b.g.visible = a < 0.25;
      }
    }
    if (this.breakers.size > L.length + 8)
      for (const [d, b] of this.breakers)
        if (!L.includes(d)) {
          this.root.remove(b.g);
          this.breakers.delete(d);
        }
  }
}
