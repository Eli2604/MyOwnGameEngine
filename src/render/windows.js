import * as THREE from 'three';
import { FRAMES, GLASS_TYPES, insideOutline, paneAt } from '../sim/windowShape.js';
import { WATER_UNIFORMS } from './waterSurface.js';
import { wearRain } from './glassRain.js';
import { patchShader } from './shaderPatch.js';
import { mat, matUnique } from './materials.js';
import { cullDynamic } from './culling.js';
import { BOX_REFLECT_GLSL, TRIM_RULES, streetOf } from './buildingTrim.js';
import { ssrBlendPatch } from './ssr.js';
import { ssrOwn } from './velocity.js';
import { ssrCopyHook } from './waterMirror.js';

/**
 * The windows (library/models/window.json, sim/windows.js) as they look: the frame round the opening (its
 * material), the mullions and transoms or a rose's spokes, the panes: translucent, tinted (or
 * stained), and partly a mirror (more at a glancing look: Fresnel) of the street and the sky, box-projected as the voxel
 * windows' glass is (render/buildingTrim.js BOX_REFLECT_GLSL: the room behind it is drawn there too), with the rain's
 * beads on them (render/glassRain.js); diamond quarries in lead came; a laminated pane's web of
 * cracks; a broken pane's jagged edges left in its frame; and the shards, flying and lying.
 */
const hexRgb = (s) => {
  const n = parseInt(String(s ?? '#dceaf0').replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

// (the reflection's numbers, shared: the eye over the street, the blur; the facing building's tint: buildingTrim.json reflect)
const RF = TRIM_RULES.reflect;
const GLASS_U = {
  uGlassR: { value: new THREE.Vector4(RF.f0, RF.strength, RF.eye, RF.rough) },
  uGlassF: { value: new THREE.Vector4(...new THREE.Color(RF.facadeColour).toArray(), RF.facade) },
};

/** glass: the window's place for its reflection ({ c: its middle, n: out, st: [ground, depth, top] }, world m). */
function glassMaterial(colour, opacity, glass = null) {
  const m = matUnique('glass', { color: new THREE.Color(...colour), rough: 0.04, metal: 0, opacity, side: THREE.DoubleSide, depthWrite: false });
  m.userData.glassU = {
    uGlassC: { value: new THREE.Vector3(...(glass?.c ?? [0, 0, 0])) },
    uGlassN: { value: new THREE.Vector3(...(glass?.n ?? [0, 0, 1])) },
    uGlassS: { value: new THREE.Vector4(...(glass?.st ?? [-1e4, -RF.maxDepth, 0]), 0) },
  };
  // (WP-SSR2: its own screen-space reflection, over the copy of the opaque scene its first draw takes: render/ssr.js
  // SSR_BLEND_GLSL, render/waterMirror.js ssrCopyHook; the pass not to trace what is seen through it as well: ssrOwn)
  ssrOwn(m);
  m.onBeforeRender = ssrCopyHook;
  patchShader(m, 'windows:20', function (sh) {
    Object.assign(sh.uniforms, GLASS_U, this.userData.glassU);
    ssrBlendPatch(sh);
    sh.uniforms.uWSky = WATER_UNIFORMS.uWSky;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n  vGW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uWSky;\nuniform vec3 uGlassC;\nuniform vec3 uGlassN;\nuniform vec4 uGlassS;\nuniform vec4 uGlassR;\nuniform vec4 uGlassF;\nvarying vec3 vGW;')
      .replace('void main() {', `${BOX_REFLECT_GLSL}\nvoid main() {`)
      .replace(
        '#include <opaque_fragment>',
        `{
  // partly a mirror: the street and the sky in it box-projected (from inside the room, the sky's map as it is), more
  // at a glancing look (Fresnel, glass n = 1.5: 4% head on)
  float fr = 0.04 + 0.96 * pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 5.0);
  vec3 gV = normalize( vGW - cameraPosition );
  float onF = 0.0;
  vec3 gDir = reflect( gV, -uGlassN );
  if ( dot( gV, uGlassN ) < 0.0 ) gDir = trimBoxDir( vGW, reflect( gV, uGlassN ), uGlassN, uGlassC, uGlassS, uGlassR.z, onF );
  vec3 gEnv = trimEnv( gDir, uGlassR.w, uWSky * 0.95 );
  gEnv = mix( gEnv, uGlassF.rgb * max( gEnv.r, max( gEnv.g, gEnv.b ) ), onF * uGlassF.w );
  // (WP-SSR2: what is on the screen where its own reflected ray meets it, over the box-projected probe: render/ssr.js)
  gEnv = ssrOverV( gEnv, -vViewPosition, normal );
  outgoingLight = mix(outgoingLight, gEnv, min(1.0, (fr + 0.12) * uGlassR.y));
  diffuseColor.a = min(1.0, diffuseColor.a + fr * 0.85 + 0.06);
}
#include <opaque_fragment>`,
      );
  });
  m.customProgramCacheKey = () => 'window-glass-v2';
  return wearRain(m);
}

/** The pane's surface: a rect or a rose's sector, cut to the window's outline (an arch's top). */
function paneGeometry(p, q) {
  if (q.sector) {
    const [a0, a1, r0, r1] = q.sector;
    const g = r0 > 0 ? new THREE.RingGeometry(r0, r1, 24, 1, a0, a1 - a0) : new THREE.CircleGeometry(r1, 24, a0, a1 - a0);
    g.translate(0, p.height / 2, 0);
    return g;
  }
  const W = q.u1 - q.u0, H = q.v1 - q.v0;
  const whole = [[q.u0, q.v0], [q.u1, q.v0], [q.u0, q.v1], [q.u1, q.v1]].every(([u, v]) => insideOutline(p, u * 0.999, v * 0.999));
  if (whole) {
    const g = new THREE.PlaneGeometry(W, H);
    g.translate((q.u0 + q.u1) / 2, (q.v0 + q.v1) / 2, 0);
    return g;
  }
  // (cut to the arch: small cells, those inside it)
  const c = Math.max(0.02, Math.min(W, H) / 30);
  const pos = [];
  for (let v = q.v0; v < q.v1 - 1e-6; v += c)
    for (let u = q.u0; u < q.u1 - 1e-6; u += c) {
      const u1 = Math.min(q.u1, u + c), v1 = Math.min(q.v1, v + c);
      if (!insideOutline(p, (u + u1) / 2, (v + v1) / 2)) continue;
      pos.push(u, v, 0, u1, v, 0, u1, v1, 0, u, v, 0, u1, v1, 0, u, v1, 0);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** The outline as a closed polyline (u, v), for the frame. */
function outlinePoints(p) {
  const W = p.width, H = p.height;
  if (p.shape === 'rose') {
    const R = Math.min(W, H) / 2;
    return Array.from({ length: 49 }, (_, k) => [Math.cos((k / 48) * Math.PI * 2) * R, H / 2 + Math.sin((k / 48) * Math.PI * 2) * R]);
  }
  if (p.shape === 'lancet') {
    const archH = Math.min(H * 0.6, (W * Math.sqrt(3)) / 2);
    const spring = H - archH, R = archH / (Math.sqrt(3) / 2);
    const pts = [[-W / 2, 0], [W / 2, 0], [W / 2, spring]];
    for (let k = 1; k <= 12; k++) {
      // the right arc (centred on the left springing point) up to the point, then the left one down
      const a = (k / 12) * (Math.PI / 3);
      pts.push([-W / 2 + Math.cos(a) * R, spring + Math.sin(a) * R]);
    }
    for (let k = 11; k >= 0; k--) {
      const a = (k / 12) * (Math.PI / 3);
      pts.push([W / 2 - Math.cos(a) * R, spring + Math.sin(a) * R]);
    }
    pts.push([-W / 2, 0]);
    return pts;
  }
  return [[-W / 2, 0], [W / 2, 0], [W / 2, H], [-W / 2, H], [-W / 2, 0]];
}

/** A bar from a to b (u, v) of width t and depth d (a frame's side, a mullion, a spoke). */
function bar(a, b, t, d, mat) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const m = new THREE.Mesh(new THREE.BoxGeometry(L + t, t, d), mat);
  m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0);
  m.rotation.z = Math.atan2(b[1] - a[1], b[0] - a[0]);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

const rand = (s) => {
  let x = s >>> 0 || 1;
  return () => ((x = (x * 16807) % 2147483647) / 2147483647);
};

export class WindowRenderer {
  constructor(parent) {
    this.group = new THREE.Group();
    parent.add(this.group);
    this.items = [];
    // the shards: thin triangles (float, stained) and little cubes (tempered)
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, -0.15, 0.5, 0, 0, -0.3, 0, 0.25], 3));
    tri.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    const shardMat = mat('glass', { color: 0xffffff, rough: 0.05, metal: 0.1, opacity: 0.55, side: THREE.DoubleSide, rain: 0 });
    this.tris = new THREE.InstancedMesh(tri, shardMat, 4000);
    this.tris.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(4000 * 3), 3);
    this.cubes = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.7, 1), mat('glass', { color: 0xd8eeec, rough: 0.04, metal: 0.55, opacity: 0.8, depthWrite: true, rain: 0 }), 4000); // (tempered cubes: their faces catch the sky, glittering where they lie)
    for (const m of [this.tris, this.cubes]) {
      m.count = 0;
      cullDynamic(m, { pad: 0.05 });
      this.group.add(m);
    }
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.e = new THREE.Euler();
    this.s = new THREE.Vector3();
    this.p = new THREE.Vector3();
  }

  setWorld(world) {
    this.world = world;
    for (const it of this.items) {
      this.group.remove(it.g);
      it.g.traverse((o) => o.geometry?.dispose());
    }
    this.items = [];
    this.built = false;
  }

  build() {
    const w = this.world;
    this.built = true;
    for (const W of w.windows ?? []) {
      const p = W.params;
      const g = new THREE.Group();
      g.position.set(...W.origin);
      g.rotation.y = Math.atan2(-W.across[2], W.across[0]);
      const F = FRAMES[p.frame] ?? FRAMES.wood;
      const fm = mat(p.frame === 'aluminium' ? 'aluminium' : p.frame === 'steel' ? 'paint' : p.frame === 'lead' ? 'iron' : 'wood', { color: new THREE.Color(...F.color), rough: p.frame === 'aluminium' ? 0.35 : p.frame === 'steel' || p.frame === 'lead' ? 0.5 : 0.8, metal: p.frame === 'aluminium' || p.frame === 'steel' ? 0.6 : 0, wear: p.frame === 'wood' || p.frame === 'steel' ? 0.15 : 0 });
      const t = p.frameWidth, d = Math.max(0.04, t * 0.8);
      const pts = outlinePoints(p);
      for (let k = 0; k + 1 < pts.length; k++) g.add(bar(pts[k], pts[k + 1], t, d, fm));
      for (const b of W.layout?.bars ?? []) g.add(bar(b.a, b.b, t * 0.6, d * 0.8, fm));
      const tint = p.glass === 'stained' ? null : hexRgb(p.tint) ?? GLASS_TYPES.float.tint;
      const frosted = p.glass === 'frosted' || p.surface === 'frosted';
      // (the street before it, for the glass's box-projected reflection: render/buildingTrim.js streetOf)
      const gc = [W.origin[0], W.origin[1] + p.height / 2, W.origin[2]];
      const st = streetOf(w, gc[0], gc[1], gc[2], W.out[0], W.out[2]);
      const glass = { c: gc, n: [W.out[0], 0, W.out[2]], st: [st.ground, st.depth, st.top] };
      const panes = (W.panes ?? []).map((q) => {
        const mesh = new THREE.Mesh(paneGeometry(p, q), glassMaterial(q.colour ?? tint, q.colour ? 0.72 : frosted ? 0.62 : p.glass === 'thick' ? 0.3 : 0.16, glass));
        // (frosted: the etched face a matt, milky white; thick: its ripples blur what is seen in it)
        if (frosted) mesh.material.roughness = 0.6;
        else if (p.glass === 'thick') mesh.material.roughness = 0.18;
        mesh.renderOrder = 3;
        // (it casts the sun's shadow: the light through it is drawn on the floor by its glass, render/glassLight.js)
        mesh.castShadow = true;
        g.add(mesh);
        return mesh;
      });
      // lead came: diamond quarries over the panes; stained glass in irregular pieces (each pane its own: it goes with it)
      const cames = (W.panes ?? []).map((_, k) => (p.inlets === 'diamonds' || p.glass === 'stained' ? this.came(p, W, k) : null));
      for (const c of cames) if (c) g.add(c);
      this.group.add(g);
      this.items.push({ W, g, panes, cames, crack: [], ver: -1, fm });
    }
  }

  /** The lead came of pane k: a diamond lattice (or, stained, an irregular one) clipped to it. */
  came(p, W, k) {
    const pos = [];
    const step = p.inlets === 'diamonds' ? 0.14 : 0.1;
    const R = Math.max(p.width, p.height) * 1.5;
    const r = rand(W.owner * 31 + 7);
    const add = (a, b) => {
      // (in short pieces, those inside the opening)
      const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.03);
      for (let s = 0; s < n; s++) {
        const u0 = a[0] + ((b[0] - a[0]) * s) / n, v0 = a[1] + ((b[1] - a[1]) * s) / n;
        const u1 = a[0] + ((b[0] - a[0]) * (s + 1)) / n, v1 = a[1] + ((b[1] - a[1]) * (s + 1)) / n;
        const um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
        if (insideOutline(p, um, vm) && paneAt(W.layout, p, um, vm) === k) pos.push(u0, v0, 0.004, u1, v1, 0.004, u0, v0, -0.004, u1, v1, -0.004);
      }
    };
    for (let c = -R; c <= R; c += step) {
      const j = p.glass === 'stained' && p.inlets !== 'diamonds' ? (r() - 0.5) * step * 0.8 : 0;
      add([c + j - R, -R + p.height / 2], [c - j + R, R + p.height / 2]);
      add([c + j + R, -R + p.height / 2], [c - j - R, R + p.height / 2]);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x2a2b2d }));
  }

  /** A laminated pane's web of cracks round where it was struck; a broken pane's jagged edges. */
  marks(it, k) {
    const { W } = it;
    const P = W.panes[k];
    const p = W.params;
    const r = rand((P.crazed?.seed ?? W.owner * 97 + k) + 1);
    const pos = [];
    if (P.crazed) {
      const c = [P.crazed.u, P.crazed.v];
      const R = Math.max(P.u1 - P.u0, P.v1 - P.v0);
      for (let s = 0; s < 14; s++) {
        let a = (s / 14) * Math.PI * 2 + r() * 0.3, q = c.slice();
        for (let t = 0; t < 10; t++) {
          const n = [q[0] + Math.cos(a) * R * 0.08, q[1] + Math.sin(a) * R * 0.08];
          if (!insideOutline(p, n[0], n[1]) || n[0] < P.u0 || n[0] > P.u1 || n[1] < P.v0 || n[1] > P.v1) break;
          pos.push(q[0], q[1], 0.003, n[0], n[1], 0.003);
          q = n;
          a += (r() - 0.5) * 0.5;
        }
      }
      for (const rr of [0.06, 0.13, 0.22]) {
        for (let s = 0; s < 20; s++) {
          const a0 = (s / 20) * Math.PI * 2, a1 = ((s + 1) / 20) * Math.PI * 2;
          const A = [c[0] + Math.cos(a0) * rr * (0.85 + 0.3 * r()), c[1] + Math.sin(a0) * rr];
          const B = [c[0] + Math.cos(a1) * rr * (0.85 + 0.3 * r()), c[1] + Math.sin(a1) * rr];
          if (insideOutline(p, A[0], A[1]) && insideOutline(p, B[0], B[1])) pos.push(A[0], A[1], 0.003, B[0], B[1], 0.003);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xe8f0f2, transparent: true, opacity: 0.8 }));
    }
    // broken: jagged teeth of glass left along its edges (float glass; tempered leaves none)
    if (p.glass === 'tempered' || P.sector) return null;
    const tri = [];
    const edge = (a, b, inward) => {
      const n = 3 + Math.floor(r() * 4);
      for (let s = 0; s < n; s++) {
        const t0 = r(), t1 = Math.min(1, t0 + 0.08 + r() * 0.2);
        const A = [a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0];
        const B = [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1];
        const L = (0.03 + r() * 0.12) * Math.min(1, Math.min(P.u1 - P.u0, P.v1 - P.v0) * 2);
        const tip = [(A[0] + B[0]) / 2 + inward[0] * L, (A[1] + B[1]) / 2 + inward[1] * L];
        if ([A, B, tip].every((q) => insideOutline(p, q[0], q[1]))) tri.push(A[0], A[1], 0, B[0], B[1], 0, tip[0], tip[1], 0);
      }
    };
    edge([P.u0, P.v0], [P.u1, P.v0], [0, 1]);
    edge([P.u0, P.v1], [P.u1, P.v1], [0, -1]);
    edge([P.u0, P.v0], [P.u0, P.v1], [1, 0]);
    edge([P.u1, P.v0], [P.u1, P.v1], [-1, 0]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(tri, 3));
    g.computeVertexNormals();
    return new THREE.Mesh(g, it.panes[k].material);
  }

  update() {
    const w = this.world;
    if (!w) return;
    if (!this.built && w.windowsReady) this.build();
    for (const it of this.items) {
      const v = it.W.version ?? 0;
      if (v === it.ver) continue;
      it.ver = v;
      it.W.panes.forEach((P, k) => {
        it.panes[k].visible = !P.broken;
        if (it.cames[k]) it.cames[k].visible = !P.broken;
        if ((P.broken || P.crazed) && !it.crack[k]) {
          const m = this.marks(it, k);
          if (m) {
            it.g.add(m);
            it.crack[k] = m;
          } else it.crack[k] = true;
        }
      });
    }
    this.drawShards(w.shards ?? []);
  }

  drawShards(S) {
    let nt = 0, nc = 0;
    const col = this.tris.instanceColor.array;
    for (const q of S) {
      this.p.set(q.p[0], q.p[1], q.p[2]);
      this.e.set(q.rot[0], q.rot[1], q.rot[2]);
      this.q.setFromEuler(this.e);
      if (q.kind === 'cube') {
        if (nc >= (this.shardMax ?? 4000)) continue; // (the tier's most: render/quality.js FX_TIERS.shards)
        this.s.setScalar(q.size);
        this.m.compose(this.p, this.q, this.s);
        this.cubes.setMatrixAt(nc++, this.m);
        continue;
      }
      if (nt >= (this.shardMax ?? 4000)) continue;
      // (each its own shape: a long sliver or a broad piece)
      const a = [1, 1.6, 0.7, 1.2][q.shape ?? 0];
      this.s.set(q.size * a, 1, q.size / a);
      this.m.compose(this.p, this.q, this.s);
      this.tris.setMatrixAt(nt, this.m);
      const c = q.colour ?? [0.85, 0.93, 0.95];
      col[nt * 3] = c[0];
      col[nt * 3 + 1] = c[1];
      col[nt * 3 + 2] = c[2];
      nt++;
    }
    this.tris.count = nt;
    this.cubes.count = nc;
    this.tris.instanceMatrix.needsUpdate = true;
    this.tris.instanceColor.needsUpdate = true;
    this.cubes.instanceMatrix.needsUpdate = true;
  }
}
