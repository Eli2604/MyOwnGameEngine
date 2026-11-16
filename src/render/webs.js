import * as THREE from 'three';
import { lod } from './lod.js';
import { webBasis, stepWebSway } from '../sim/webs.js';

/**
 * Spider webs (sim/webs.js) drawn close up: silk threads (one-pixel lines, pale and faint, a
 * little brighter where the light catches them) and, when the air is damp, drops of dew strung
 * along the capture spiral like beads (an instanced sphere each, glassy).
 *
 * The geometry is built once per web in world space, at rest, each vertex carrying how far it
 * is from what anchors it (`sway`: 1 at the hub, 0 at the frame); the vertex shader moves it by
 * the hub's sway (sim/webs.js stepWebSway, run here every frame) times that.
 *
 * Level of detail (render/lod.js, by size on the screen): the dew only above ~110 px, the
 * threads above ~35 px, nothing smaller (a web is only seen close to).
 */
export const WEB_LOD = [110, 35];
const MAX_DROPS = 500;

function rng(seed) {
  let s = seed * 2654435761 >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Lets a material move its vertices by `uOff` × their `sway`. */
function swayable(mat, uniform) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uOff = uniform;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float sway;\nuniform vec3 uOff;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += uOff * sway;');
  };
  mat.customProgramCacheKey = () => 'web-sway';
  return mat;
}

/** The threads and the dew of one web: segments [x,y,z,...] with a sway per vertex; drop positions. */
export function webGeometry(web) {
  const { u, v } = web.basis ?? webBasis(web.n);
  const P = web.p;
  const at = (a, r) => [P[0] + (Math.cos(a) * u[0] + Math.sin(a) * v[0]) * r, P[1] + (Math.cos(a) * u[1] + Math.sin(a) * v[1]) * r, P[2] + (Math.cos(a) * u[2] + Math.sin(a) * v[2]) * r];
  const pos = [];
  const sway = [];
  const seg = (a, b, sa, sb) => {
    pos.push(...a, ...b);
    sway.push(sa, sb);
  };
  const anchors = [...web.anchors].sort((x, y) => x.a - y.a);
  const R = web.radius;
  // the frame: from anchor to anchor, the threads it is hung from
  const frame = anchors.map((q) => ({ a: q.a, r: Math.min(q.r, R * 1.15) }));
  // where a ray from the hub at angle a meets the frame (the polygon through the anchors)
  const frameAt = (a) => {
    for (let k = 0; k < frame.length; k++) {
      const p0 = frame[k];
      const p1 = frame[(k + 1) % frame.length];
      let a1 = p1.a;
      if (a1 <= p0.a) a1 += Math.PI * 2;
      let aa = a;
      if (aa < p0.a) aa += Math.PI * 2;
      if (aa >= p0.a && aa <= a1) {
        // the chord between the two anchors, in the plane: its distance along the ray at aa
        const x0 = Math.cos(p0.a) * p0.r;
        const y0 = Math.sin(p0.a) * p0.r;
        const x1 = Math.cos(a1) * p1.r;
        const y1 = Math.sin(a1) * p1.r;
        const dx = Math.cos(aa);
        const dy = Math.sin(aa);
        const ex = x1 - x0;
        const ey = y1 - y0;
        const den = dx * ey - dy * ex;
        if (Math.abs(den) < 1e-9) return Math.min(p0.r, p1.r);
        const t = (x0 * ey - y0 * ex) / den;
        return Math.max(R * 0.2, Math.min(t, R * 1.15));
      }
    }
    return R;
  };
  for (let k = 0; k < frame.length; k++) {
    const p0 = frame[k];
    const p1 = frame[(k + 1) % frame.length];
    seg(at(p0.a, p0.r), at(p1.a, p1.r), 0, 0);
    // the thread from the frame's corner to where it is tied on
    const q = anchors[k];
    if (q.r > p0.r) seg(at(p0.a, p0.r), at(q.a, q.r), 0, 0);
  }
  const rand = rng(web.seed ?? 1);
  const drops = [];
  if (web.kind === 'tangle') {
    // a cobweb: threads every which way between the frame and points inside it
    const n = 30 + web.radials * 2;
    const pt = () => {
      const a = rand() * Math.PI * 2;
      const r = frameAt(a) * Math.sqrt(rand());
      return { a, r, s: 1 - r / frameAt(a) };
    };
    for (let k = 0; k < n; k++) {
      const a = pt();
      const b = rand() < 0.4 ? { a: rand() * Math.PI * 2, r: 0, s: 0 } : pt();
      if (b.r === 0) {
        b.r = frameAt(b.a);
        b.s = 0;
      }
      seg(at(a.a, a.r), at(b.a, b.r), a.s, b.s);
      if (rand() < 0.5) drops.push({ p: at(a.a, a.r), s: a.s });
    }
  } else {
    const nr = web.radials;
    const len = [];
    for (let i = 0; i < nr; i++) {
      const a = (i / nr) * Math.PI * 2 + (rand() - 0.5) * 0.08;
      const L = frameAt(((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2));
      len.push({ a, L });
      seg(P, at(a, L), 1, 0);
    }
    // the capture spiral: round and round from near the hub out, never past the frame
    const turns = web.turns;
    const r0 = R * 0.16;
    for (let j = 0; j < turns; j++)
      for (let i = 0; i < nr; i++) {
        const A = len[i];
        const B = len[(i + 1) % nr];
        const f0 = (j + i / nr) / turns;
        const f1 = (j + (i + 1) / nr) / turns;
        const ra = Math.min(r0 + (R - r0) * f0, A.L * 0.92);
        const rb = Math.min(r0 + (R - r0) * f1, B.L * 0.92);
        const pa = at(A.a, ra);
        const pb = at(B.a, rb);
        const sa = 1 - ra / A.L;
        const sb = 1 - rb / B.L;
        seg(pa, pb, sa, sb);
        // dew beads along the sticky spiral
        const n = Math.floor(rand() * 2.2);
        for (let k = 0; k < n; k++) {
          const t = rand();
          drops.push({ p: [pa[0] + (pb[0] - pa[0]) * t, pa[1] + (pb[1] - pa[1]) * t, pa[2] + (pb[2] - pa[2]) * t], s: sa + (sb - sa) * t });
        }
      }
  }
  // (a fixed order, thinned by the dew when drawn)
  for (let k = drops.length - 1; k > 0; k--) {
    const j = Math.floor(rand() * (k + 1));
    [drops[k], drops[j]] = [drops[j], drops[k]];
  }
  return { pos: new Float32Array(pos), sway: new Float32Array(sway), drops: drops.slice(0, MAX_DROPS) };
}

export class WebRenderer {
  constructor(root) {
    this.group = new THREE.Group();
    this.group.name = 'webs';
    root.add(this.group);
    this.items = new Map();
    this.world = null;
    this.time = 0;
    this.dropGeo = new THREE.SphereGeometry(1, 8, 6);
  }

  setWorld(world) {
    for (const it of this.items.values()) this.dispose(it);
    this.items.clear();
    this.world = world;
  }

  dispose(it) {
    this.group.remove(it.obj);
    it.lines.geometry.dispose();
    it.lines.material.dispose();
    if (it.drops) {
      it.drops.geometry.dispose();
      it.drops.material.dispose();
    }
  }

  build(web) {
    const g = webGeometry(web);
    const off = { value: new THREE.Vector3() };
    const obj = new THREE.Group();
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(g.pos, 3));
    lg.setAttribute('sway', new THREE.BufferAttribute(g.sway, 1));
    const lm = swayable(new THREE.LineBasicMaterial({ color: 0xe8edf2, transparent: true, opacity: 0.4, depthWrite: false }), off);
    const lines = new THREE.LineSegments(lg, lm);
    lines.frustumCulled = false;
    obj.add(lines);
    let drops = null;
    if (g.drops.length) {
      const geo = this.dropGeo.clone();
      const sw = new Float32Array(g.drops.length);
      const dm = swayable(new THREE.MeshStandardMaterial({ color: 0xdfeefa, roughness: 0.04, metalness: 0.2, transparent: true, opacity: 0.8, emissive: 0x223040, emissiveIntensity: 0.4 }), off);
      drops = new THREE.InstancedMesh(geo, dm, g.drops.length);
      const m = new THREE.Matrix4();
      const rand = rng((web.seed ?? 1) + 7);
      g.drops.forEach((d, k) => {
        const r = 0.0012 + 0.0018 * rand();
        m.makeScale(r, r * 1.15, r).setPosition(d.p[0], d.p[1] - r * 0.3, d.p[2]);
        drops.setMatrixAt(k, m);
        sw[k] = d.s;
      });
      // (an instance's scale would scale its offset: the sway goes on after it, see below)
      geo.setAttribute('sway', new THREE.InstancedBufferAttribute(sw, 1));
      dm.onBeforeCompile = (sh) => {
        sh.uniforms.uOff = off;
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', '#include <common>\nattribute float sway;\nuniform vec3 uOff;')
          .replace('#include <project_vertex>', '#include <project_vertex>\nmvPosition = modelViewMatrix * (instanceMatrix * vec4(transformed, 1.0) + vec4(uOff * sway, 0.0));\ngl_Position = projectionMatrix * mvPosition;');
      };
      dm.customProgramCacheKey = () => 'web-drop';
      drops.frustumCulled = false;
      obj.add(drops);
    }
    this.group.add(obj);
    return { obj, lines, drops, off, nDrops: g.drops.length, lod: {} };
  }

  /** Every frame: which webs are drawn, how much dew shows, the sway. `light` 0..1: the scene's light. */
  update(dt, light = 1) {
    const w = this.world;
    this.time += dt;
    if (!w?.webs?.length) return;
    const step = Math.min(dt, 0.1);
    for (const web of w.webs) {
      let it = this.items.get(web);
      if (!web.ok || web.burnt || web.torn) {
        if (it) it.obj.visible = false;
        continue;
      }
      const lv = lod.level(it?.lod ?? (web._lod ??= {}), web.p[0], web.p[1], web.p[2], web.radius * 1.2, WEB_LOD);
      if (lv >= 2) {
        if (it) it.obj.visible = false;
        continue;
      }
      if (!it) {
        it = this.build(web);
        it.lod = web._lod;
        this.items.set(web, it);
      }
      it.obj.visible = true;
      const s = stepWebSway(web, step, this.time);
      it.off.value.set(s[0], s[1], s[2]);
      it.lines.material.opacity = 0.18 + 0.3 * Math.min(1, light);
      if (it.drops) {
        it.drops.visible = lv === 0 && (web.dew ?? 0) > 0.03;
        it.drops.count = Math.round(it.nDrops * Math.min(1, web.dew ?? 0));
      }
    }
  }
}
