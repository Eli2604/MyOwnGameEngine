import * as THREE from 'three';
import { cullDynamic } from './culling.js';
import { mat } from './materials.js';
import { merge, ring, lathe } from './villageKit.js';
import { lod } from './lod.js';
import { LIVE } from './quality.js';
import { RigPointLight } from './lightRig.js';
import { objectModel, wantObjectFile, drawsFrom } from './objectFiles.js';

/**
 * The climbing gym drawn (models/climbGym.js; its life: sim/climbGym.js; PLAN3 DR), in the model's
 * frame (the prop's place and heading are the gym's). Its geometry is library files, modeled once by
 * git e0001b44:scripts/makeClimbGymFile.mjs and drawn from them (render/objectFiles.js):
 *
 *  - buildings/climb-gym-hall: the hall inside (floors, walls, the glass front, trusses, ducts, mats,
 *    rooms, training area, bar, the city through the glass, the LED high-bays);
 *  - buildings/climb-gym-exterior: the building in the city (cladding, glass front, the sign, canopy).
 *
 * In code, what is not the file's: the real lights (a few by the quality), and what moves: the drinks
 * (made, carried, on the tables, the empties on the tray), the people's gear (chalk bags, harnesses),
 * chalk dust in the air where they climb and chalk up (more on higher tiers); G.focus (the camera) for
 * the climbers' detail (sim/climbGym.js climbLod). The walls to climb are the climbing rocks'
 * (render/climbRock.js, render/climbGymWall.js: models/climbRock.js surface 'gym'), drawn as the
 * procedural region `climbFace` of nature/rocks/climb-rock (objects/procedural.js); its people the
 * figures' (render/enemies.js).
 */
export const GYM_HALL_OBJECT = 'buildings/climb-gym-hall';
export const GYM_EXTERIOR_OBJECT = 'buildings/climb-gym-exterior';
drawsFrom(GYM_HALL_OBJECT, GYM_EXTERIOR_OBJECT);

function canvasOf(w, h, draw) {
  if (typeof document === 'undefined' || typeof document.createElement('canvas').getContext !== 'function') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export class ClimbGymDrawing {
  constructor(pr, world) {
    this.pr = pr;
    this.world = world;
    this.p = pr.params ?? {};
    this.group = new THREE.Group();
    this.group.name = 'climbGym';
    this.t = 0;
    // (the materials of what moves: the drinks and the tray)
    const M = (this.M = {
      black: mat('gunmetal', { color: 0x18191b, rough: 0.5, rain: 0 }),
      white: mat('ceramic', { color: 0xeeeeea, rough: 0.35, rain: 0 }),
    });
    // (the gym's geometry from its file; in a page it arrives a moment after the prop)
    const id = (this.objectId = this.p.part === 'outside' ? GYM_EXTERIOR_OBJECT : GYM_HALL_OBJECT);
    const mount = () => {
      const F = objectModel(id);
      if (!F) return false;
      this.file = F;
      this.group.add(F.group);
      return true;
    };
    if (!mount()) wantObjectFile(id).then(mount).catch((e) => console.warn('climb gym file', id, e?.message ?? e));
    if (this.p.part !== 'outside') {
      this.buildLights();
      this.buildLife();
    }
  }

  get G() {
    return (this.world?.climbGyms ?? []).find((g) => g.owner === this.pr.owner) ?? null;
  }

  /** The real lights of the hall (a few by the quality: they cost per pixel); the LED high-bays are the file's. */
  buildLights() {
    const n = LIVE.crowdNear >= 1.5 ? 6 : 3;
    const pick = this.p.lights.filter((_, k) => k % Math.ceil(this.p.lights.length / n) === 1).slice(0, n);
    for (const q of pick) {
      const L = new RigPointLight(0xfff1dc, 60, 28, 1.6);
      L.position.set(q[0], q[1] - 0.6, q[2]);
      this.group.add(L);
    }
    const hemi = new THREE.HemisphereLight(0xfff6ea, 0x6f6a62, 0.6);
    hemi.position.set(0, this.p.H - 1, 0);
    this.group.add(hemi);
  }

  // ------------------------------------------------------------ what moves

  buildLife() {
    // the drinks: a coffee cup (and saucer), a pint glass (beer in it), a bottle, a mug of tea; the tray
    const cup = merge([lathe([[0.001, 0], [0.04, 0], [0.047, 0.08], [0.044, 0.08], [0.037, 0.006], [0.001, 0.006]], 12), ring(0.022, 0.005, 10, 4).rotateZ(Math.PI / 2).translate(0.05, 0.045, 0), lathe([[0.001, -0.005], [0.075, -0.005], [0.075, 0], [0.001, 0.002]], 14)]);
    const pint = lathe([[0.001, 0], [0.034, 0], [0.042, 0.16], [0.039, 0.16], [0.031, 0.008], [0.001, 0.008]], 12);
    const beer = lathe([[0.001, 0.008], [0.031, 0.008], [0.038, 0.13], [0.001, 0.13]], 12);
    const foam = lathe([[0.001, 0.13], [0.038, 0.13], [0.039, 0.15], [0.001, 0.152]], 12);
    const bottle = lathe([[0.001, 0], [0.032, 0], [0.032, 0.17], [0.012, 0.23], [0.012, 0.27], [0.001, 0.27]], 10);
    const tray = lathe([[0.001, 0], [0.2, 0], [0.21, 0.02], [0.2, 0.02], [0.001, 0.005]], 18);
    const mk = (geos, mats) => {
      const g = new THREE.Group();
      geos.forEach((q, k) => g.add(new THREE.Mesh(q, mats[k])));
      g.visible = false;
      this.group.add(g);
      return g;
    };
    const glassM = mat('glass', { color: 0xdfe8ea, opacity: 0.35, rain: 0 });
    const beerM = mat('glass', { color: 0xd99a1c, rough: 0.15, opacity: 0.85, depthWrite: true, rain: 0 });
    this.drinkKinds = {
      coffee: () => mk([cup], [this.M.white]),
      tea: () => mk([cup], [mat('ceramic', { color: 0x2e5f8a, rough: 0.35, rain: 0 })]),
      beer: () => mk([pint, beer, foam], [glassM, beerM, this.M.white]),
      soda: () => mk([bottle], [mat('glass', { color: 0xc9a227, rough: 0.15, opacity: 0.8, depthWrite: true, rain: 0 })]),
      water: () => mk([bottle], [mat('glass', { color: 0x9cc7d8, rough: 0.1, opacity: 0.6, depthWrite: true, rain: 0 })]),
      tray: () => mk([tray], [this.M.black]),
    };
    this.drinks = new Map();
    // the people's gear: a chalk bag at the back of the waist, a harness (its belt and leg loops, the belay loop)
    this.gearGeo = {
      bag: lathe([[0.001, 0], [0.06, 0], [0.065, 0.14], [0.055, 0.16], [0.001, 0.16]], 12),
      belt: ring(0.19, 0.02, 24, 5),
      loop: ring(0.085, 0.014, 16, 4),
    };
    this.gearMat = { bag: [mat('fabric', { color: 0x9a2f3a, rain: 0 }), mat('fabric', { color: 0x2a6a4a, rain: 0 }), mat('fabric', { color: 0x3a3a46, rain: 0 })], harness: mat('fabric', { color: 0x2b2f3a, rough: 0.75, rain: 0 }), loop: mat('plastic', { color: 0xd8b12a, rough: 0.6, rain: 0 }) };
    this.gear = new Map();
    // chalk dust: a few hundred motes, puffed where a hand goes into a bag and round the climbers, drifting, settling
    const N = Math.round(260 * Math.max(0.5, LIVE.crowdNear ?? 1));
    this.dust = { n: N, p: new Float32Array(N * 3), v: new Float32Array(N * 3), life: new Float32Array(N), k: 0 };
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(this.dust.p, 3));
    this.dustPts = new THREE.Points(dg, new THREE.PointsMaterial({ color: 0xf4f2ec, size: 0.035, transparent: true, opacity: 0.55, depthWrite: false, sizeAttenuation: true, map: canvasOf(32, 32, (x) => { const g = x.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 32, 32); }) }));
    cullDynamic(this.dustPts);
    this.group.add(this.dustPts);
  }

  toL(q) {
    const O = this.pr.p ?? [0, 0, 0];
    const a = this.pr.heading ?? 0, c = Math.cos(a), s = Math.sin(a);
    const dx = q[0] - O[0], dz = q[2] - O[2];
    return [c * dx - s * dz, q[1] - O[1], s * dx + c * dz];
  }
  /** Where a man's right hand is with a drink (before him at chest height, or at his mouth). */
  handOf(e, up = 1.02, fwd = 0.3, side = -0.17) {
    const f = [Math.sin(e.yaw), Math.cos(e.yaw)], r = [Math.cos(e.yaw), -Math.sin(e.yaw)];
    return [e.p[0] + f[0] * fwd + r[0] * side, e.p[1] + up, e.p[2] + f[1] * fwd + r[1] * side];
  }

  update(dt) {
    this.t += dt;
    if (this.p.part === 'outside') return;
    const G = this.G;
    if (!G) return;
    // (the climbers' detail by the camera: sim/climbGym.js climbLod)
    if (lod.cam) G.focus = lod.cam.slice();
    const head = this.pr.heading ?? 0;
    // the drinks where they are: made on the back counter, carried, on the tables, the empties on the tray
    const seen = new Set();
    for (const D of G.drinks ?? []) {
      if (D.state === 'ordered' || D.state === 'clean') continue;
      let g = this.drinks.get(D);
      if (!g) this.drinks.set(D, (g = this.drinkKinds[D.kind]?.() ?? this.drinkKinds.coffee()));
      seen.add(D);
      let p = D.p;
      if (D.by && (D.state === 'held' || D.state === 'carried')) p = this.handOf(D.by);
      if (D.state === 'tray' && D.by) p = this.handOf(D.by, 1.08, 0.32, 0);
      if (!p) {
        g.visible = false;
        continue;
      }
      g.visible = true;
      g.position.set(...this.toL(p));
      g.rotation.y = (D.by?.yaw ?? 0) - head;
      // (an empty: the beer gone from the glass)
      if (D.kind === 'beer' && g.children[1]) g.children[1].scale.y = D.state === 'empty' || D.state === 'tray' ? 0.05 : Math.max(0.15, D.level ?? 1);
    }
    for (const [D, g] of this.drinks)
      if (!seen.has(D)) {
        this.group.remove(g);
        this.drinks.delete(D);
      }
    // the bartender's tray when he collects
    const bar = G.staff?.bar?.e;
    if (bar) {
      this.tray ??= this.drinkKinds.tray();
      this.tray.visible = bar.carry === 'tray';
      if (this.tray.visible) this.tray.position.set(...this.toL(this.handOf(bar, 1.05, 0.32, 0)));
    }
    // their gear: the chalk bag at the back of the waist, the harness on the roped
    const gseen = new Set();
    const cam = lod.cam;
    for (const P of G.people ?? []) {
      const e = P.e;
      if (!e?.gear) continue;
      // (only near the camera: a chalk bag 20 m off is a pixel)
      if (cam && Math.hypot(e.p[0] - cam[0], e.p[1] - cam[1], e.p[2] - cam[2]) > 22) continue;
      let g = this.gear.get(e);
      if (!g) {
        g = new THREE.Group();
        const bag = new THREE.Mesh(this.gearGeo.bag, this.gearMat.bag[P.id % 3]);
        bag.position.set(0, -0.08, -0.17);
        g.add(bag);
        if (e.gear.harness) {
          const belt = new THREE.Mesh(this.gearGeo.belt, this.gearMat.harness);
          belt.scale.set(1, 1, 0.82);
          g.add(belt);
          for (const s of [-1, 1]) {
            const lp = new THREE.Mesh(this.gearGeo.loop, this.gearMat.harness);
            lp.position.set(0.09 * s, -0.16, 0.01);
            lp.rotation.z = 0.25 * s;
            g.add(lp);
          }
          const bl = new THREE.Mesh(this.gearGeo.loop, this.gearMat.loop);
          bl.scale.setScalar(0.4);
          bl.rotation.x = Math.PI / 2;
          bl.position.set(0, -0.07, 0.15);
          g.add(bl);
        }
        this.group.add(g);
        this.gear.set(e, g);
      }
      gseen.add(e);
      // (his hips: the climb's pose on the wall, else standing, seated, hanging)
      const hips = e.onRock?.pose?.hips ?? [e.p[0], e.p[1] + (e.anim === 'sitChair' || e.anim === 'talkSit' ? 0.5 : 0.98), e.p[2]];
      g.position.set(...this.toL(hips));
      g.rotation.y = (e.onRock?.pose?.yaw ?? e.yaw) - head;
    }
    for (const [e, g] of this.gear)
      if (!gseen.has(e)) {
        this.group.remove(g);
        this.gear.delete(e);
      }
    this.stepDust(dt, G);
  }

  /** Chalk dust: puffs where a hand goes into the bag and off the climbers' hands, drifting down and settling. */
  stepDust(dt, G) {
    const D = this.dust;
    const puff = (p, n, s = 0.25) => {
      for (let k = 0; k < n; k++) {
        const i = D.k++ % D.n;
        const q = this.toL(p);
        D.p.set([q[0] + (Math.random() - 0.5) * 0.15, q[1] + (Math.random() - 0.5) * 0.15, q[2] + (Math.random() - 0.5) * 0.15], i * 3);
        D.v.set([(Math.random() - 0.5) * s, Math.random() * s * 0.6, (Math.random() - 0.5) * s], i * 3);
        D.life[i] = 4 + Math.random() * 5;
      }
    };
    for (const P of G.people ?? []) {
      const e = P.e;
      if (!e) continue;
      if (e.anim === 'chalkUp' && Math.random() < dt * 6) puff(this.handOf(e, 1.0, 0.1, 0), 2);
      const pose = e.onRock?.pose;
      if (pose?.hands && Math.random() < dt * 1.5) puff(Math.random() < 0.5 ? pose.hands.L ?? pose.hips : pose.hands.R ?? pose.hips, 1, 0.12);
      if (e.anim === 'hang' && Math.random() < dt * 2) puff(this.handOf(e, 2.2, 0.05, 0), 1, 0.1);
    }
    for (let i = 0; i < D.n; i++) {
      if (D.life[i] <= 0) {
        D.p[i * 3 + 1] = -50;
        continue;
      }
      D.life[i] -= dt;
      const j = i * 3;
      // (air drag; a slow fall: fine dust settles at a few cm a second)
      D.v[j] *= 1 - 1.5 * dt;
      D.v[j + 2] *= 1 - 1.5 * dt;
      D.v[j + 1] = D.v[j + 1] * (1 - 1.5 * dt) - 0.04 * dt;
      D.p[j] += D.v[j] * dt + Math.sin(this.t * 0.7 + i) * 0.01 * dt;
      D.p[j + 1] += D.v[j + 1] * dt;
      D.p[j + 2] += D.v[j + 2] * dt;
    }
    this.dustPts.geometry.attributes.position.needsUpdate = true;
  }
}
