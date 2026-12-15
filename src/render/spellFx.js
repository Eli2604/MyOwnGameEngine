import * as THREE from 'three';
import { cullDynamic } from './culling.js';
import { RigPointLight, requestLight } from './lightRig.js';
import { adaptFlame } from './flameLook.js';
import { particlesFor } from './particles.js';

/**
 * What a spell looks like (ai/magic.js, ai/weatherMagic.js: the sim's w.spellFx, w.bolts and the
 * casters' m.casting). The spells act through the world's physics (a bolt lights a fire, the rain
 * is the weather's rain); this draws the casting itself:
 *  - the staff's glow: a light and a halo at the head of the staff (over his right hand) while he
 *    casts, its colour the spell's (fire orange, air pale blue, mist white, the weather's violet,
 *    the day's gold);
 *  - a fire bolt in flight: a hot core, the fire round it and trailing behind it the one fire's (the
 *    particle system's flames and embers, render/particles.js; its light the light rig's: PLAN3 EB);
 *  - a blink: a flash where he was and where he is;
 *  - a gust: pale streaks out along the cast for a moment;
 *  - the weather's and the day's: a ring of cloud swirling up over him and widening while the sky
 *    turns (WEATHER_RAMP s), lit from inside.
 */
const COLOR = { fireBolt: 0xff8a2a, gust: 0xbfe0ff, ward: 0xf2f2ff, blink: 0xc9a8ff, weather: 0x9a7cff, time: 0xffd36a, bookPull: 0xffd36a, forcePush: 0xcfe8ff, shield: 0x8fd8ff, weightless: 0xb69cff, light: 0xc8b8ff, heavy: 0x6a4cc8, lift: 0xd0a8ff, well: 0x5a3aa8, push: 0xe0c8ff, slow: 0x6fb8ff, haste: 0xffa040, stasis: 0xbfefff, dispel: 0xffffff };
const colorOf = (spell) => COLOR[spell] ?? (spell === 'timeShift' ? COLOR.time : COLOR.weather);

export class SpellFx {
  constructor(parent) {
    this.root = new THREE.Group();
    this.root.name = 'spellFx';
    parent.add(this.root);
    const glowMat = (c, o = 0.8) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const ball = new THREE.SphereGeometry(1, 12, 8);
    // the staffs' glows (a pool) and their light (one, the nearest cast's)
    this.glows = Array.from({ length: 4 }, () => {
      const g = new THREE.Group();
      const core = new THREE.Mesh(ball, glowMat(0xffffff, 0.9));
      const halo = new THREE.Mesh(ball, glowMat(0xffffff, 0.3));
      core.scale.setScalar(0.07);
      halo.scale.setScalar(0.25);
      g.add(core, halo);
      g.visible = false;
      this.root.add(g);
      return { g, core, halo };
    });
    this.light = new RigPointLight(0xffffff, 0, 12, 2);
    this.root.add(this.light);
    // the bolts in flight (a pool)
    this.bolts = Array.from({ length: 6 }, () => {
      const g = new THREE.Group();
      const core = new THREE.Mesh(ball, adaptFlame(glowMat(0xffe0a0, 1)));
      const glow = new THREE.Mesh(ball, adaptFlame(glowMat(COLOR.fireBolt, 0.25)));
      const trail = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.12, 1, 8, 1, true).rotateX(Math.PI / 2).translate(0, 0, -0.5), adaptFlame(glowMat(COLOR.fireBolt, 0.12)));
      core.scale.setScalar(0.07);
      glow.scale.setScalar(0.18);
      g.add(core, glow, trail);
      g.visible = false;
      this.root.add(g);
      return { g, trail };
    });
    // the swirls (the weather's, the day's): a ring of puffs each
    const puff = new THREE.SphereGeometry(1, 8, 6);
    this.swirls = Array.from({ length: 2 }, () => {
      const g = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({ color: 0xdedcf0, transparent: true, opacity: 0.5, depthWrite: false });
      const inner = glowMat(COLOR.weather, 0.5);
      const puffs = Array.from({ length: 18 }, (_, k) => {
        const m = new THREE.Mesh(puff, k % 3 ? mat : inner);
        g.add(m);
        return m;
      });
      g.visible = false;
      this.root.add(g);
      return { g, puffs, mat, inner };
    });
    // flashes and streaks (blink, gust, ward): a pool of spheres
    this.flashes = Array.from({ length: 8 }, () => {
      const m = new THREE.Mesh(ball, glowMat(0xffffff, 0.6));
      m.visible = false;
      this.root.add(m);
      return m;
    });
    // a target marked by laser for fire support (ai/fireSupport.js w.lasers): a faint red beam and its spot
    this.laserGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3));
    this.laser = new THREE.LineSegments(this.laserGeo, new THREE.LineBasicMaterial({ color: 0xff2a1a, transparent: true, opacity: 0.55 }));
    cullDynamic(this.laser);
    this.root.add(this.laser);
    this.spot = new THREE.Mesh(ball, glowMat(0xff2a1a, 0.9));
    this.spot.scale.setScalar(0.06);
    this.root.add(this.spot);
    this.world = null;
    // the shield bubbles (ai/bookMagic.js m.shield): a sphere round the caster while it holds
    this.bubbles = Array.from({ length: 4 }, () => {
      const m = new THREE.Mesh(ball, glowMat(COLOR.shield, 0.16));
      m.visible = false;
      this.root.add(m);
      return m;
    });
  }

  setWorld(w, me) {
    this.world = w;
    if (me !== undefined) this.me = me;
  }

  update() {
    const w = this.world;
    for (const G of this.glows) G.g.visible = false;
    for (const B of this.bolts) B.g.visible = false;
    for (const S of this.swirls) S.g.visible = false;
    for (const F of this.flashes) F.visible = false;
    for (const B of this.bubbles ?? []) B.visible = false;
    this.light.intensity = 0;
    this.laser.visible = this.spot.visible = false;
    if (!w) return;
    const now = w.time ?? 0;
    const lz = []; // (the designators' beams and dots are render/soldierFx.js's now: scattered by smoke, fog and the dark)
    if (lz.length) {
      const P = this.laserGeo.attributes.position.array;
      lz.forEach((L, k) => (P.set(L.from, k * 6), P.set(L.to, k * 6 + 3)));
      this.laserGeo.setDrawRange(0, lz.length * 2);
      this.laserGeo.attributes.position.needsUpdate = true;
      this.laser.visible = true;
      this.spot.position.set(...lz[0].to);
      this.spot.visible = true;
    }
    // the staffs glowing while they cast
    let gi = 0;
    for (const m of w.enemies ?? []) {
      const C = m.casting;
      if (!C || gi >= this.glows.length) continue;
      const G = this.glows[gi++];
      const u = Math.min(1, (now - C.t0) / Math.max(0.1, C.dur));
      const pulse = Math.sin(Math.PI * u);
      // (the staff's head: over his right hand, up)
      const sx = Math.cos(m.yaw ?? 0), sz = -Math.sin(m.yaw ?? 0);
      const up = C.spell && ['windStorm', 'rainCall', 'fogCall', 'hailCall', 'snowCall', 'clearSky', 'timeShift'].includes(C.spell) ? 2.25 : 1.75;
      G.g.position.set(m.p[0] - sx * 0.25, m.p[1] + up, m.p[2] - sz * 0.25);
      const c = colorOf(C.spell);
      G.core.material.color.setHex(c);
      G.halo.material.color.setHex(c);
      G.halo.scale.setScalar(0.2 + 0.25 * pulse);
      G.halo.material.opacity = 0.2 + 0.35 * pulse;
      G.g.visible = true;
      if (gi === 1) {
        this.light.color.setHex(c);
        this.light.position.copy(G.g.position);
        this.light.intensity = 3 * pulse;
      }
    }
    // the bolts in flight
    const dt = Math.min(0.05, Math.max(0, now - (this.lastT ?? now)));
    this.lastT = now;
    const fx = (this.fx ??= particlesFor(this.root));
    (w.bolts ?? []).slice(0, this.bolts.length).forEach((b, k) => {
      const B = this.bolts[k];
      B.g.position.set(b.p[0], b.p[1], b.p[2]);
      B.g.lookAt(b.p[0] + b.v[0], b.p[1] + b.v[1], b.p[2] + b.v[2]);
      B.trail.scale.set(1, 1, Math.min(3, Math.hypot(...b.v) * 0.06));
      B.g.visible = true;
      // the fire: flames shed round it and left behind along its way, embers, its light in the rig
      boltFire(fx, b, dt, k);
    });
    // the swirls, the flashes
    let si = 0, fi = 0;
    for (const f of w.spellFx ?? []) {
      const u = Math.min(1, (now - f.t0) / f.dur);
      if (f.kind === 'weather' || f.kind === 'time') {
        const S = this.swirls[si++];
        if (!S) continue;
        S.g.visible = true;
        S.g.position.set(f.p[0], f.p[1] + 3 + 7 * u, f.p[2]);
        S.inner.color.setHex(f.kind === 'time' ? COLOR.time : COLOR.weather);
        // (the puffs of cloud lit by the light there is (this.air: render/view.js airLight), their
        // glow fainter in the dark: by night they were bright white and violet balls)
        const L = this.air;
        S.mat.color.setHex(0xdedcf0);
        if (L) S.mat.color.multiply(L);
        S.mat.opacity = 0.55 * Math.sin(Math.PI * u);
        S.inner.opacity = 0.4 * Math.sin(Math.PI * u) * (L ? 0.3 + 0.7 * Math.min(1, Math.max(L.r, L.g, L.b)) : 1);
        const r = 1.5 + 9 * u;
        S.puffs.forEach((m, k) => {
          const a = (k / S.puffs.length) * Math.PI * 2 + now * (1.6 - u);
          m.position.set(Math.cos(a) * r, Math.sin(a * 3 + now) * 0.4, Math.sin(a) * r);
          m.scale.setScalar(0.6 + 1.4 * u + 0.2 * Math.sin(k));
        });
        continue;
      }
      const F = this.flashes[fi++];
      if (!F) continue;
      F.material.color.setHex(colorOf(f.kind));
      if (f.kind === 'gust' || f.kind === 'ward') {
        // out along the cast
        const d = f.dir ?? [0, 0, 1];
        const s = 1 + 6 * u;
        F.position.set(f.p[0] + d[0] * s, f.p[1] + d[1] * s - 0.2, f.p[2] + d[2] * s);
        F.scale.set(0.3 + u, 0.3 + u, 0.3 + u);
      } else {
        F.position.set(...(f.to ?? f.p));
        F.scale.setScalar(0.3 + 1.2 * u);
      }
      F.material.opacity = 0.6 * (1 - u);
      F.visible = true;
    }
    // the shield bubbles: round a caster whose bubble holds (his shield's share left, its size)
    // (the player's mage is set at each scene change, or found through the view's hook each frame:
    // he is made only when you first cast, and his place follows you)
    let bi = 0;
    const me = this.meFound?.() ?? this.me ?? null;
    const seen = new Set();
    for (const m of [...(w.enemies ?? []), me]) {
      if (!m?.p || seen.has(m)) continue;
      seen.add(m);
      const S = m?.shield;
      if (!S || !(S.hp > 0) || bi >= (this.bubbles?.length ?? 0)) continue;
      const B = this.bubbles[bi++];
      const frac = S.max ? S.hp / S.max : 1;
      B.position.set(m.p[0], m.p[1] + 1, m.p[2]);
      B.scale.setScalar(1.15 + 0.15 * Math.sin(now * 2.1 + bi));
      B.material.opacity = 0.08 + 0.12 * frac;
      B.visible = true;
    }
  }
}

/**
 * A fire bolt's fire (PLAN3 EB): flames over its path since the last frame (so a fast bolt leaves a
 * continuous tongue, not dots), each pushed back along its way and rising, a few embers, a puff of thin
 * smoke now and then; its light a one-off of the light rig, keyed to the bolt.
 */
export function boltFire(fx, b, dt, k = 0) {
  if (!fx || !(dt > 0)) return 0;
  const sp = Math.hypot(b.v[0], b.v[1], b.v[2]) || 1;
  const n = Math.min(40, Math.ceil(dt * 220));
  let made = 0;
  for (let i = 0; i < n; i++) {
    const u = Math.random();
    const x = b.p[0] - b.v[0] * dt * u, y = b.p[1] - b.v[1] * dt * u, z = b.p[2] - b.v[2] * dt * u;
    made += fx.emit('flame', { pos: [x, y, z], vel: [-b.v[0] * 0.08, -b.v[1] * 0.08 + 0.4, -b.v[2] * 0.08], size: 0.16 + 0.1 * Math.random(), life: [0.12, 0.3], spread: 0.05, jitter: 0.5, heat: 0.9, lod: false });
  }
  if (Math.random() < dt * 25) fx.emit('ember', { pos: b.p, vel: [-b.v[0] * 0.15, 0.5, -b.v[2] * 0.15], count: 2, jitter: 1.2 });
  if (Math.random() < dt * 8) fx.emit('smoke', { pos: [b.p[0] - b.v[0] * 0.05, b.p[1], b.p[2] - b.v[2] * 0.05], vel: [0, 0.4, 0], size: 0.25, grow: 5, life: 1.6, alpha: 0.35 });
  requestLight({ pos: [b.p[0], b.p[1], b.p[2]], color: 0xff8a3a, intensity: 6, range: 9, ttl: 0, key: 'fireBolt' + k, priority: 2 });
  void sp;
  return made;
}
