import * as THREE from 'three';
import { cullDynamic } from './culling.js';
import { particlesFor } from './particles.js';
import { RigPointLight } from './lightRig.js';
import { tornDecals } from './thinVoxels.js';

/**
 * Marks on surfaces and shots in the air: blood splatter on walls and floors
 * (fresh red, drying to a dark brown), falling drops, bullet and arrow holes
 * (dark, with chipped stone round them), and the muzzle flash and a short
 * tracer of each shot.
 */
export function splatTexture(kind) {
  if (typeof document === 'undefined' || typeof document.createElement('canvas').getContext !== 'function') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const r = (() => {
    let s = kind.length * 7919;
    return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  })();
  if (kind === 'blood') {
    // a central splash with droplets and runs
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    for (let k = 0; k < 18; k++) {
      const a = (k / 18) * Math.PI * 2;
      const rr = 26 + r() * 20;
      ctx.lineTo(64 + Math.cos(a) * rr, 64 + Math.sin(a) * rr);
    }
    ctx.fill();
    for (let k = 0; k < 26; k++) {
      const a = r() * Math.PI * 2;
      const d = 38 + r() * 24;
      ctx.beginPath();
      ctx.arc(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 1 + r() * 4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'chip') {
    // spalled stone: a lighter ragged ring
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2;
      const rr = 34 + r() * 26;
      ctx.lineTo(64 + Math.cos(a) * rr, 64 + Math.sin(a) * rr);
    }
    ctx.fill();
  } else if (kind === 'torn') {
    // a torn edge (FEAT-363 stage 4): a sheet's paper face torn back from the hole in frayed tongues, the broken core
    // under it, fibres standing out (render/thinVoxels.js tornDecals)
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    for (let k = 0; k < 22; k++) {
      const a = (k / 22) * Math.PI * 2;
      const rr = (k % 2 ? 22 : 34) + r() * 22;
      ctx.lineTo(64 + Math.cos(a) * rr, 64 + Math.sin(a) * rr);
    }
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineCap = 'round';
    for (let k = 0; k < 18; k++) {
      const a = r() * Math.PI * 2, r0 = 30 + r() * 16, r1 = r0 + 6 + r() * 14;
      ctx.lineWidth = 0.6 + r() * 1.4;
      ctx.beginPath();
      ctx.moveTo(64 + Math.cos(a) * r0, 64 + Math.sin(a) * r0);
      ctx.lineTo(64 + Math.cos(a + (r() - 0.5) * 0.3) * r1, 64 + Math.sin(a + (r() - 0.5) * 0.3) * r1);
      ctx.stroke();
    }
  } else if (kind === 'crack') {
    // a starred crack (PLAN3 DM: hail on a tile, a chip in a pane): thin rays out from a small
    // crushed middle, forking, a ring or two across them
    ctx.strokeStyle = '#fff';
    ctx.lineCap = 'round';
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(64, 64, 4, 0, Math.PI * 2);
    ctx.fill();
    const rays = 7 + Math.floor(r() * 4);
    for (let k = 0; k < rays; k++) {
      let a = (k / rays) * Math.PI * 2 + r() * 0.5, x = 64, y = 64, len = 26 + r() * 34;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let st = 0; st < 6 && len > 0; st++) {
        const d = Math.min(len, 6 + r() * 8);
        a += (r() - 0.5) * 0.5;
        x += Math.cos(a) * d;
        y += Math.sin(a) * d;
        ctx.lineTo(x, y);
        len -= d;
        if (r() < 0.25) {
          const b = a + (r() < 0.5 ? 1 : -1) * (0.4 + r() * 0.5);
          ctx.moveTo(x, y);
          ctx.lineTo(x + Math.cos(b) * 10, y + Math.sin(b) * 10);
          ctx.moveTo(x, y);
        }
        ctx.lineWidth = Math.max(0.8, ctx.lineWidth * 0.8);
      }
      ctx.stroke();
    }
    ctx.lineWidth = 1;
    for (const rr of [12 + r() * 6, 26 + r() * 10]) {
      ctx.beginPath();
      ctx.arc(64, 64, rr, r() * 6, r() * 6 + 2 + r() * 3);
      ctx.stroke();
    }
  } else if (kind === 'scrape') {
    // a scrape (PLAN3 FD, sim/contact.js): streaks along one way, ragged at their ends
    ctx.strokeStyle = '#fff';
    ctx.lineCap = 'round';
    for (let k = 0; k < 16; k++) {
      const y = 40 + r() * 48, x0 = 10 + r() * 30, x1 = 88 + r() * 30;
      ctx.globalAlpha = 0.35 + r() * 0.65;
      ctx.lineWidth = 0.8 + r() * 2.6;
      ctx.beginPath();
      ctx.moveTo(x0, y);
      ctx.lineTo(x1, y + (r() - 0.5) * 6);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  } else if (kind === 'dent') {
    // a dent: a dish, its far side in shadow and a bright crease along its near rim (lit as from above)
    const g = ctx.createRadialGradient(58, 54, 6, 64, 64, 58);
    g.addColorStop(0, 'rgba(255,255,255,0.15)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.75)');
    g.addColorStop(0.8, 'rgba(255,255,255,0.35)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  } else {
    // a hole: black centre, darker rim
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.9)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  const t = new THREE.CanvasTexture(c);
  return t;
}

const MAX = 900;

/** How far a mark (blood, a hole, a chip) stands off the face it is on (m). */
export const DECAL_LIFT = 0.018;

export class BloodRenderer {
  constructor(scene) {
    this.group = new THREE.Group();
    scene.add(this.group);
    this.meshes = {};
    const plane = new THREE.PlaneGeometry(1, 1);
    for (const kind of ['blood', 'hole', 'chip', 'arrow', 'scorch', 'crack', 'scrape', 'dent', 'torn']) {
      const tex = splatTexture(kind === 'arrow' || kind === 'scorch' ? 'hole' : kind);
      const mat = new THREE.MeshStandardMaterial({
        map: tex, alphaMap: tex, transparent: true, depthWrite: false, roughness: kind === 'blood' ? 0.35 : 0.95,
        color: 0xffffff, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      });
      const m = new THREE.InstancedMesh(plane, mat, MAX);
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
      m.count = 0;
      cullDynamic(m);
      m.renderOrder = 2;
      this.meshes[kind] = m;
      this.group.add(m);
    }
    // drops in the air
    this.dropGeo = new THREE.BufferGeometry();
    this.dropPos = new Float32Array(600 * 3);
    this.dropGeo.setAttribute('position', new THREE.BufferAttribute(this.dropPos, 3));
    this.drops = new THREE.Points(this.dropGeo, new THREE.PointsMaterial({ color: 0x6a0606, size: 0.025, sizeAttenuation: true }));
    cullDynamic(this.drops);
    this.group.add(this.drops);
    // tracers / muzzle flashes
    this.tracerGeo = new THREE.BufferGeometry();
    this.tracerPos = new Float32Array(40 * 6);
    this.tracerGeo.setAttribute('position', new THREE.BufferAttribute(this.tracerPos, 3));
    this.tracers = new THREE.LineSegments(this.tracerGeo, new THREE.LineBasicMaterial({ color: 0xffe0a0, transparent: true, opacity: 0.7 }));
    cullDynamic(this.tracers);
    this.group.add(this.tracers);
    this.flash = new RigPointLight(0xffc070, 0, 6, 2);
    this.group.add(this.flash);
    this.version = -1;
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.z = new THREE.Vector3(0, 0, 1);
  }

  setWorld(world) {
    this.world = world;
    this.version = -1;
    this.tornVersion = -1;
    this.torn = null;
  }

  update(time) {
    const w = this.world;
    if (!w) return;
    // decals: rebuilt when there are new ones, recoloured as blood dries
    const counts = { blood: 0, hole: 0, chip: 0, arrow: 0, scorch: 0, crack: 0, scrape: 0, dent: 0, torn: 0 };
    const n = new THREE.Vector3();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    // (the torn edges round holes punched in sheets: worked out again as they change, render/thinVoxels.js)
    const tornNow = this.tornVersion !== (w.tornVersion ?? 0);
    if (tornNow) (this.torn = tornDecals(w)), (this.tornVersion = w.tornVersion ?? 0);
    const rebuild = this.version !== (w.decalVersion ?? 0) || tornNow;
    for (const d of this.torn?.length ? [...(w.decals ?? []), ...this.torn] : w.decals ?? []) {
      const m = this.meshes[d.kind] ?? this.meshes.hole;
      const k = counts[d.kind in counts ? d.kind : 'hole']++;
      if (k >= MAX) continue;
      if (rebuild) {
        n.set(...d.n);
        this.q.setFromUnitVectors(this.z, n);
        // a random turn about the normal
        this.q.multiply(new THREE.Quaternion().setFromAxisAngle(this.z, d.seed * Math.PI * 2));
        // (off the face by DECAL_LIFT: over a finish drawn over the voxels, render/officeDress.js's tiles a hair proud of them)
        p.set(d.p[0] + d.n[0] * DECAL_LIFT, d.p[1] + d.n[1] * DECAL_LIFT, d.p[2] + d.n[2] * DECAL_LIFT);
        const r = d.r * 2;
        s.set(r, r, r);
        this.m.compose(p, this.q, s);
        m.setMatrixAt(k, this.m);
      }
      const c = m.instanceColor.array;
      if (d.kind === 'blood') {
        // fresh: bright red; dries in a few minutes to dark brown
        const age = Math.min(1, (w.time - d.t) / 240);
        c[k * 3] = 0.42 - 0.26 * age;
        c[k * 3 + 1] = 0.02 + 0.03 * age;
        c[k * 3 + 2] = 0.02 + 0.02 * age;
      } else if (d.tone) {
        // (by what it is in: sim/wounds.js bulletHole: bright bare steel, splintered wood, chipped stone)
        c[k * 3] = d.tone[0];
        c[k * 3 + 1] = d.tone[1];
        c[k * 3 + 2] = d.tone[2];
      } else if (d.kind === 'chip') {
        c[k * 3] = c[k * 3 + 1] = c[k * 3 + 2] = 0.65;
      } else if (d.kind === 'scorch') {
        // soot from a blast: black at its middle, fading out
        c[k * 3] = 0.02;
        c[k * 3 + 1] = 0.018;
        c[k * 3 + 2] = 0.016;
      } else {
        c[k * 3] = c[k * 3 + 1] = c[k * 3 + 2] = 0.03;
      }
    }
    for (const [kind, m] of Object.entries(this.meshes)) {
      m.count = Math.min(MAX, counts[kind]);
      if (rebuild) m.instanceMatrix.needsUpdate = true;
      m.instanceColor.needsUpdate = true;
    }
    this.version = w.decalVersion ?? 0;
    // drops
    const drops = w.drops ?? [];
    const nd = Math.min(600, drops.length);
    for (let k = 0; k < nd; k++) this.dropPos.set(drops[k].p, k * 3);
    this.dropGeo.setDrawRange(0, nd);
    this.dropGeo.attributes.position.needsUpdate = true;
    // (the drops drawn by the one particle system where the view has one: a stream of 'blood', lit as a
    // matt thing by the scene: PLAN3 EB)
    const fx = particlesFor(this.drops);
    if (fx) {
      const S = (this.dropStream ??= fx.stream('bloodDrops', 'blood', 600));
      S.begin();
      for (let k = 0; k < nd; k++) S.add(drops[k].p[0], drops[k].p[1], drops[k].p[2], 0.03, 0.14, 0.003, 0.003, 0.95);
      S.end();
      this.drops.visible = false;
    }
    // shots: a tracer for 60 ms, and the flash of the last one
    let nt = 0;
    let last = null;
    for (const t of w.tracers ?? []) {
      if (w.time - t.t > 0.06) continue;
      this.tracerPos.set(t.a, nt * 6);
      this.tracerPos.set(t.b, nt * 6 + 3);
      nt++;
      last = t;
    }
    this.tracerGeo.setDrawRange(0, nt * 2);
    this.tracerGeo.attributes.position.needsUpdate = true;
    if (last) {
      this.flash.position.set(...last.a);
      this.flash.intensity = 6;
    } else this.flash.intensity *= 0.5;
    void time;
  }
}
