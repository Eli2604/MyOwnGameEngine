import * as THREE from 'three';
import { cullDynamic } from './culling.js';
import { buildJetMesh, shadeJetPart, JET_OBJECT } from './jetMesh.js';
import { objectFileReady, wantObjectFile } from './objectFiles.js';
import { radioSay } from '../audio/radio.js';
import { PilotFigure } from './pilotFigure.js';
import { FlareFx } from './flares.js';
import { cursor, eventsOf } from '../sim/events.js';
import { ParticleSystem, particlesFor, PARTICLE_KINDS } from './particles.js';

/**
 * The flights of jets (ai/flight.js, world.flights): each member drawn with the jet's own mesh
 * (render/jetMesh.js), banking and climbing as it flies; afterburner flames by its throttle; its
 * rockets; smoke and fire trailing from the parts that are hit and burning (sim/jetDamage.js),
 * the fall, the fireball and splash where it comes down. Optionally (showPaths) each one's trail
 * and the target, and the leader's radio calls spoken (radio).
 */
const PUFF_KIND = { fire: 'fireball', smoke: 'smoke', spray: 'spray', true: 'fireball', false: 'smoke' };
const _p = new THREE.Vector3(), _q = new THREE.Vector3();

/**
 * Fire, smoke and spray puffs: a thin emitter onto the one particle system (render/particles.js; it
 * was 400–600 sprites a user, each its own material: ~2 300 objects in a scene with a tank, a heli, a
 * frigate and a flight). Into the view's system where parent is in the view's scene (positions taken
 * from parent's frame to the world's), else a system of its own on parent (the editor's stages).
 */
export class Puffs {
  constructor(parent, n = 400) {
    this.parent = parent;
    this.fx = particlesFor(parent);
    this.own = !this.fx;
    if (this.own) this.fx = new ParticleSystem(parent, { cap: { glow: n * 8, lit: n } });
  }
  /**
   * kind: 'fire' | 'smoke' | 'spray' | 'dust' | 'steam' (true/false: fire/smoke), or any other particle
   * kind (render/particles.js: 'spark', 'debris', 'splash'… at its own size and life, opts passed on); size in metres (a puff's start; smoke and
   * spray grow to 5× it); v its velocity (default: fire 3 m/s up, smoke and spray 1.5), life s; opts:
   * color (smoke's albedo, else a dark grey), wind (× the scene's wind: 0 for smoke held under a deck).
   */
  emit(p, kind, size = 2, v = null, life = null, opts = null) {
    const K = PUFF_KIND[kind] ?? (PARTICLE_KINDS[kind] ? kind : 'smoke');
    const fire = K === 'fireball';
    const puff = PUFFY[K];
    let pos = p, vel = v ?? (fire ? FIRE_UP : SMOKE_UP);
    if (!this.own) {
      // (the parent's frame to the world's: the view's system draws in the world)
      const M = this.parent.matrixWorld;
      pos = _p.copy(p).applyMatrix4(M);
      vel = _q.copy(vel).add(p).applyMatrix4(M).sub(pos);
    }
    if (!puff && !fire) return this.fx.emit(K, { pos, vel, size, life: life ?? undefined, ...opts });
    return this.fx.emit(K, {
      pos, vel, size: fire ? size : size * 0.6, grow: fire ? 0.5 : 5, life: life ?? (fire ? 0.8 : K === 'spray' ? 1.6 : 4), jitter: fire ? 0.4 : 0.2,
      color: opts?.color ?? (K === 'smoke' ? SMOKE_GREY : null), wind: opts?.wind, drag: 1.5, accel: K === 'spray' ? 0 : null,
    });
  }
  update(dt) {
    if (this.own) this.fx.update(dt);
  }
  clear() {
    if (this.own) this.fx.clear();
  }
  dispose() {
    if (this.own) this.fx.dispose();
  }
}
const PUFFY = { smoke: 1, spray: 1, dust: 1, steam: 1 };
const FIRE_UP = new THREE.Vector3(0, 3, 0), SMOKE_UP = new THREE.Vector3(0, 1.5, 0);
const SMOKE_GREY = [0.075, 0.068, 0.062]; // (#4d4945, linear: the puffs' grey as it was)

export class FlightRenderer {
  constructor(scene) {
    this.scene = scene;
    this.items = new Map(); // flight record → { jets, trails, rockets }
    this.showPaths = false;
    this.radio = true;
    this.fx = new Puffs(scene);
    this.rocketGeo = new THREE.CylinderGeometry(0.12, 0.12, 2.2, 6).rotateZ(Math.PI / 2);
    this.rocketMat = new THREE.MeshBasicMaterial({ color: 0xf2efe6 });
    this._v = new THREE.Vector3();
  }

  setWorld(world) {
    for (const it of this.items.values()) this.drop(it);
    this.items.clear();
    this.world = world;
    cursor(this, 'flights', { from: 'now' }).reset(eventsOf(world));
    this.fx.clear();
  }

  drop(it) {
    for (const j of it.jets) this.scene.remove(j.group);
    for (const t of it.trails) this.scene.remove(t.line);
    for (const f of it.pilots.values()) this.scene.remove(f.group);
    for (const r of it.rockets) this.scene.remove(r);
    it.flares?.dispose();
    if (it.target) this.scene.remove(it.target);
  }

  build(f) {
    const ai = f.ai;
    const jets = ai.members.map(() => {
      const j = buildJetMesh(f.color ?? '#6f7b86', Math.min(8, ai.o.rockets ?? 4));
      j.gear.visible = false;
      j.group.rotation.order = 'YZX';
      // the pilot in his seat, seen through the canopy
      j.pilot = new PilotFigure();
      j.pilot.group.scale.setScalar(0.85);
      j.pilot.group.position.set(...(j.anchors.pilot ?? [3.15, 1.62, 0]));
      j.pilot.update(1);
      j.group.add(j.pilot.group);
      this.scene.add(j.group);
      return j;
    });
    const trails = ai.members.map(() => {
      const n = 120;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
      geo.setDrawRange(0, 0);
      const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0x9fe0ff, transparent: true, opacity: 0.55 }));
      cullDynamic(line);
      this.scene.add(line);
      return { line, n, pts: [], t: 0 };
    });
    const target = new THREE.Mesh(new THREE.RingGeometry(18, 24, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff5040, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }));
    this.scene.add(target);
    return { jets, trails, rockets: [], target, splashes: 0, pilots: new Map(), flares: new FlareFx(this.scene) };
  }

  update(time, dt) {
    const w = this.world;
    if (!w?.flights?.length) return;
    dt = Math.min(dt ?? 0.016, 0.05);
    for (const f of w.flights) {
      const ai = f.ai;
      if (!ai) continue;
      let it = this.items.get(f);
      if (!it && !objectFileReady(JET_OBJECT)) {
        // (the jet's file not read yet: drawn once it is)
        wantObjectFile(JET_OBJECT).catch((e) => console.warn('jet file', e?.message ?? e));
        continue;
      }
      if (!it) this.items.set(f, (it = this.build(f)));
      ai.members.forEach((m, i) => this.drawJet(it.jets[i], m, it.trails[i], dt));
      // rockets in the air
      while (it.rockets.length < ai.rockets.length) {
        const r = new THREE.Mesh(this.rocketGeo, this.rocketMat);
        this.scene.add(r);
        it.rockets.push(r);
      }
      it.rockets.forEach((r, k) => {
        const q = ai.rockets[k];
        r.visible = !!q;
        if (!q) return;
        r.position.set(...q.p);
        r.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), this._v.set(...q.v).normalize());
        if (Math.random() < dt * 30) this.fx.emit(r.position.clone(), 'smoke', 1.2, null, 1.5);
      });
      // flares falling away on their smoke, missiles after them (ai/flight.js evasion)
      it.flares.update(ai.flares, ai.missiles, time ?? 0);
      // where they came down: a splash (or a fireball for a jet; a missile's burst in the air)
      for (const s of ai.splashes) {
        if (s.id <= it.splashes) continue;
        it.splashes = s.id;
        const p = new THREE.Vector3(...s.p);
        if (s.air) {
          for (let k = 0; k < 18; k++) {
            const v = new THREE.Vector3((Math.random() - 0.5) * 20, (Math.random() - 0.5) * 20, (Math.random() - 0.5) * 20);
            this.fx.emit(p, 'fire', 3, v, 0.5);
            this.fx.emit(p, 'smoke', 4, v.multiplyScalar(0.3), 3);
          }
          continue;
        }
        const n = s.big ? 40 : 14;
        for (let k = 0; k < n; k++) {
          const v = new THREE.Vector3((Math.random() - 0.5) * 14, 6 + Math.random() * 16, (Math.random() - 0.5) * 14);
          this.fx.emit(p, s.water === false ? 'smoke' : 'spray', s.big ? 6 : 3, v, 2);
          if (s.big) this.fx.emit(p, 'fire', 7, v.clone().multiplyScalar(0.6), 1.2);
        }
      }
      // the ones who ejected: the seat, the man, the canopy filling, steering, landing
      for (const P of ai.pilots) {
        let fig = it.pilots.get(P);
        if (!fig) {
          fig = new PilotFigure();
          fig.group.rotation.order = 'YXZ';
          this.scene.add(fig.group);
          it.pilots.set(P, fig);
        }
        const c = P.chute;
        fig.group.position.set(c.p[0], c.p[1] + (P.state === 'chute' && c.phase !== 'plf' ? 0 : 0.1), c.p[2]);
        fig.group.rotation.y = c.heading;
        fig.seat.visible = c.phase === 'seat';
        fig.setInflate(c.open ? c.inflate : 0);
        fig.setPose(ai.pilotPose(P));
        fig.update(dt);
        if (c.phase === 'seat') this.fx.emit(fig.group.position.clone().add(new THREE.Vector3(0, -0.4, 0)), 'fire', 1.2, new THREE.Vector3(0, -8, 0), 0.4);
      }
      it.target.visible = this.showPaths && !!(ai.attack?.T ?? ai.target);
      const T = ai.attack?.T ?? ai.target;
      if (T) it.target.position.set(T[0], T[1] + 0.5, T[2]);
      for (const t of it.trails) t.line.visible = this.showPaths;
    }
    this.fx.update(dt);
    // the radio: spoken (the event list shows the lines)
    for (const ev of cursor(this, 'flights', { from: 'now' }).read(w)) {
      // (spoken: the calls; the read-backs and 'rifle' calls only show in the event list)
      if (ev.type === 'flightRadio' && this.radio && ev.kind !== 'reply' && ev.kind !== 'fire') radioSay(ev.name.replace(/^[^:]*: /, ''));
    }
  }

  drawJet(j, m, trail, dt) {
    const g = j.group;
    g.visible = !m.gone;
    if (m.gone) return;
    g.position.set(m.p[0], m.p[1] - 1.6, m.p[2]);
    g.rotation.set(m.bank, m.h, m.gamma);
    // (its level of detail by its size on the screen: render/objectFiles.js)
    j.model.lodAt(m.p[0], m.p[1], m.p[2]);
    const fl = m.alive ? 0.25 + 0.75 * (m.throttle ?? 0.5) : 0;
    j.flame.visible = fl > 0.1;
    j.flame.scale.set(0.6 + fl * 0.5, 0.3 + fl * 1.4, 0.6 + fl * 0.5);
    // rockets fired come off the rails
    j.racks.forEach((r, k) => (r.visible = k < m.rockets));
    // the canopy jettisoned and the seat gone once he is out
    j.canopy.visible = !m.pilot && (m.dmg?.dmg.cockpit ?? 0) < 1;
    j.pilot.group.visible = !m.pilot;
    // damage: darker parts, a lost wing or tail gone, fire and smoke from the hit parts
    const d = m.dmg?.dmg ?? {};
    const part = { wingL: [j.parts.wingL], wingR: [j.parts.wingR], tail: [j.parts.tail, j.parts.fin], engines: [j.parts.engine], cockpit: [j.canopy] };
    for (const [k, list] of Object.entries(part))
      for (const p of list) {
        if (k === 'cockpit') continue;
        p.visible = k === 'engines' || (d[k] ?? 0) < 1;
        shadeJetPart(p, d[k] ?? 0, 0.6);
      }
    for (const e of m.dmg?.emitters() ?? []) {
      const p = g.localToWorld(this._v.set(e.p[0], e.p[1], e.p[2]).clone());
      if (e.fire > 0 && Math.random() < dt * 50 * e.fire) this.fx.emit(p, 'fire', 2.5 + 3 * e.fire, null, 0.7);
      if (Math.random() < dt * 25 * e.smoke) this.fx.emit(p, 'smoke', 3 + 3 * e.smoke, null, 5);
    }
    // the trail
    trail.t += dt;
    if (trail.t > 0.25) {
      trail.t = 0;
      trail.pts.push(m.p[0], m.p[1], m.p[2]);
      if (trail.pts.length > trail.n * 3) trail.pts.splice(0, 3);
      const a = trail.line.geometry.attributes.position;
      a.array.set(trail.pts);
      a.needsUpdate = true;
      trail.line.geometry.setDrawRange(0, trail.pts.length / 3);
    }
  }
}
