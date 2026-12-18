import * as THREE from 'three';
import { webBasis, stepWebSway } from '../sim/webs.js';
import { coverGeometry } from './coverFigures.js';
import { lcg } from '../sim/rng.js';
import { patchShader } from './shaderPatch.js';
import { matUnique } from './materials.js';

/** The most a web's sway (sim/webs.js stepWebSway: the wind, a body through it) moves its threads in the shader: the pad of the bounds, m. */
const WEB_PAD = 1.5;
import { cullStatic } from './culling.js';

/**
 * Spider webs (sim/webs.js) drawn close up (PLAN3 BP): silk threads, brighter where the light
 * catches them, and when the air is damp, drops of dew strung along the capture spiral like
 * beads, glinting in a low sun; a garden spider sits at the hub of some.
 *
 *  - Threads: thin ribbons about a pixel and a half wide on the screen at any distance, their
 *    edges smoothed in the shader (anti-aliased), translucent; silky: a thread lights up where it
 *    lies across the half-way vector between the eye and the sun (a fibre's highlight, as hair's),
 *    and glows looking towards the sun through it (light scattered forward), a faint sheen of
 *    colour in its highlight.
 *  - Dew: glassy beads (instanced spheres), and on each a glint (a point sprite) that twinkles as
 *    the web sways, brightest backlit: a dewy morning's sparkle.
 *  - Seen only near: a web fades in between 15 and 10 m (further for a bigger one: × radius/0.35,
 *    so a giant spider's web is seen from across a clearing); the nearest 48 are drawn.
 *  - Batched: the webs in reach are one geometry, their threads one draw call, their drops one,
 *    the glints one, the spiders one (4 at most); rebuilt only when the set in reach changes (or
 *    the dew on one of them does). The sway of each is a uniform: the vertex shader moves each
 *    vertex by its web's sway (sim/webs.js stepWebSway) times how far it is from its anchors.
 *
 * Any web in world.webs is drawn so, of any size: a giant spider's (sim/groundCover.js bigWeb) too.
 */
export const WEB_FADE = [10, 15];
/** The nearest this many webs are drawn. */
export const MAX_WEBS = 48;
const MAX_DROPS = 500;

const rng = (seed) => lcg((seed * 2654435761) >>> 0 || 1);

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
  if (web.torn) return tornGeometry(web, pos, sway);
  return { pos: new Float32Array(pos), sway: new Float32Array(sway), drops: drops.slice(0, MAX_DROPS) };
}

/** A torn web's remains drawn this long (s), fading. */
export const TORN_S = 90;

/**
 * A torn web (sim/webs.js tearWebs: tornDir the way it was pushed): the half on that side broken off;
 * what is tied to an anchor there left as a loose strand (its free end swinging), the rest hanging
 * looser from its anchors; no dew.
 */
function tornGeometry(web, pos, sway) {
  const P = web.p, d = web.tornDir ?? [1, 0, 0], R = web.radius;
  const outP = [], outS = [];
  for (let k = 0; k < sway.length; k += 2) {
    const a = [pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]], b = [pos[k * 3 + 3], pos[k * 3 + 4], pos[k * 3 + 5]];
    const sa = sway[k], sb = sway[k + 1];
    const side = ((a[0] + b[0]) / 2 - P[0]) * d[0] + ((a[2] + b[2]) / 2 - P[2]) * d[2];
    if (side > -0.1 * R) {
      // broken off: a strand left on its anchor, its free end loose
      if (sa > 0.05 && sb > 0.05) continue;
      const [q0, q1] = sa <= sb ? [a, b] : [b, a];
      const f = 0.55;
      outP.push(...q0, q0[0] + (q1[0] - q0[0]) * f, q0[1] + (q1[1] - q0[1]) * f, q0[2] + (q1[2] - q0[2]) * f);
      outS.push(0, 1.4);
    } else {
      outP.push(...a, ...b);
      outS.push(Math.min(1.4, sa * 1.4), Math.min(1.4, sb * 1.4));
    }
  }
  return { pos: new Float32Array(outP), sway: new Float32Array(outS), drops: [] };
}


const THREAD_VERT = `
uniform vec3 uOff[${MAX_WEBS}];
uniform float uFade[${MAX_WEBS}];
uniform vec2 uRes;
uniform float uWidth;
attribute vec3 aB;
attribute float aSide, aEdge, aSway, aSwayB, aWeb;
varying float vSide, vFade;
varying vec3 vT, vW;
void main() {
  int wi = int(aWeb + 0.5);
  vec3 off = uOff[wi];
  vec4 wA = modelMatrix * vec4(position + off * aSway, 1.0);
  vec4 wB = modelMatrix * vec4(aB + off * aSwayB, 1.0);
  vec4 cA = projectionMatrix * viewMatrix * wA;
  vec4 cB = projectionMatrix * viewMatrix * wB;
  vec2 sA = cA.xy / max(cA.w, 1e-4) * uRes * 0.5;
  vec2 sB = cB.xy / max(cB.w, 1e-4) * uRes * 0.5;
  vec2 d = sB - sA;
  d = length(d) > 1e-5 ? normalize(d) : vec2(1.0, 0.0);
  vec2 n = vec2(-d.y, d.x);
  cA.xy += n * aSide * uWidth / (uRes * 0.5) * cA.w;
  gl_Position = cA;
  vSide = aEdge;
  vFade = uFade[wi];
  vT = normalize(wB.xyz - wA.xyz + 1e-6);
  vW = wA.xyz;
}`;
const THREAD_FRAG = `
uniform vec3 uSun, uSunCol;
uniform float uLight, uOpacity;
varying float vSide, vFade;
varying vec3 vT, vW;
void main() {
  // (its edges smoothed: the coverage falls off across the ribbon's outer part)
  float cov = 1.0 - smoothstep(0.25, 1.0, abs(vSide));
  vec3 V = normalize(cameraPosition - vW);
  vec3 H = normalize(V + uSun);
  float th = dot(vT, H);
  float spec = pow(max(0.0, 1.0 - th * th), 90.0);
  float back = pow(max(0.0, dot(-V, uSun)), 4.0);
  vec3 silk = vec3(0.8, 0.83, 0.86) * (0.22 + 0.55 * uLight);
  silk += uSunCol * (spec * 2.2 + back * 0.9) * uLight;
  silk += spec * uLight * vec3(0.25 + 0.25 * sin(vW.x * 37.0 + vW.y * 23.0), 0.2, 0.25 + 0.25 * cos(vW.z * 31.0 + vW.y * 19.0));
  float a = vFade * cov * uOpacity * (0.22 + 0.6 * spec + 0.35 * back);
  if (a < 0.004) discard;
  gl_FragColor = vec4(silk, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const GLINT_VERT = `
uniform vec3 uOff[${MAX_WEBS}];
uniform float uFade[${MAX_WEBS}];
uniform float uTime, uPx;
uniform vec3 uSun;
attribute float aSway, aWeb, aSeed;
varying float vI;
void main() {
  int wi = int(aWeb + 0.5);
  vec3 off = uOff[wi];
  vec4 wp = modelMatrix * vec4(position + off * aSway, 1.0);
  vec4 mv = viewMatrix * wp;
  gl_Position = projectionMatrix * mv;
  float dist = -mv.z;
  vec3 V = normalize(cameraPosition - wp.xyz);
  // (a drop throws the sun back at the eye from somewhere on it; brighter looking into the light
  // through the web, twinkling as it sways: the glint runs over its curve)
  float back = 0.35 + 1.6 * pow(max(0.0, dot(-V, uSun)), 3.0) + 0.4 * pow(max(0.0, dot(V, uSun)), 2.0);
  float tw = 0.5 + 0.5 * sin(uTime * (2.0 + 3.0 * fract(aSeed * 7.13)) + aSeed * 40.0 + dot(off, vec3(310.0, 270.0, 290.0)));
  tw = tw * tw * tw * tw * tw * tw;
  vI = uFade[wi] * back * (0.25 + 0.75 * tw);
  gl_PointSize = uPx * (0.6 + 1.6 * tw) * clamp(4.0 / max(dist, 0.1), 0.35, 2.2) * uFade[wi];
}`;
const GLINT_FRAG = `
uniform vec3 uSunCol;
uniform float uLight;
varying float vI;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(q, q);
  // a bright core and a faint four-pointed star
  float core = exp(-r2 * 9.0);
  float star = exp(-abs(q.x) * 14.0) * exp(-abs(q.y) * 2.5) + exp(-abs(q.y) * 14.0) * exp(-abs(q.x) * 2.5);
  float a = (core + 0.35 * star) * vI * uLight;
  if (a < 0.01) discard;
  gl_FragColor = vec4(mix(vec3(1.0), uSunCol, 0.5) * a * 1.6, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class WebRenderer {
  constructor(root) {
    this.group = new THREE.Group();
    this.group.name = 'webs';
    root.add(this.group);
    this.cache = new Map(); // web -> its geometry (built once)
    this.world = null;
    this.time = 0;
    this.sun = new THREE.Vector3(0.3, 0.8, 0.5).normalize();
    this.U = {
      uOff: { value: Array.from({ length: MAX_WEBS }, () => new THREE.Vector3()) },
      uFade: { value: new Array(MAX_WEBS).fill(0) },
      uRes: { value: new THREE.Vector2(1600, 900) },
      uWidth: { value: 0.8 },
      uSun: { value: this.sun },
      uSunCol: { value: new THREE.Color(1, 0.95, 0.85) },
      uLight: { value: 1 },
      uOpacity: { value: 1 },
      uTime: { value: 0 },
      uPx: { value: 6 },
    };
    this.threadMat = new THREE.ShaderMaterial({ uniforms: this.U, vertexShader: THREAD_VERT, fragmentShader: THREAD_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    this.glintMat = new THREE.ShaderMaterial({ uniforms: this.U, vertexShader: GLINT_VERT, fragmentShader: GLINT_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    this.dropMat = this.offsetMat(matUnique('glass', { color: 0xe8f2fa, rough: 0.03, metal: 0.1, opacity: 0.7, emissive: 0x1a2632, emissiveIntensity: 0.5 }), 'web-drop2');
    this.spiderMat = this.offsetMat(matUnique('organic', { color: 0xffffff, vertexColors: true, rough: 0.45 }), 'web-spider2');
    this.dropGeo = new THREE.SphereGeometry(1, 8, 6);
    this.spiderGeo = null;
    this.threads = null;
    this.drops = null;
    this.glints = null;
    this.spiders = null;
    this.key = '';
    this.stats = { drawCalls: 0, webs: 0, segments: 0, drops: 0, rebuilds: 0 };
  }

  /** A standard material moved per instance by its web's sway (attributes aWeb, aSway), shrunk away as it fades. */
  offsetMat(mat, key) {
    patchShader(mat, 'webs:278', (sh) => {
      sh.uniforms.uOff = this.U.uOff;
      sh.uniforms.uFade = this.U.uFade;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>\nattribute float aSway, aWeb;\nuniform vec3 uOff[${MAX_WEBS}];\nuniform float uFade[${MAX_WEBS}];`)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed *= smoothstep(0.25, 0.7, uFade[int(aWeb + 0.5)]);')
        .replace('#include <project_vertex>', '#include <project_vertex>\nmvPosition = modelViewMatrix * (instanceMatrix * vec4(transformed, 1.0) + vec4(uOff[int(aWeb + 0.5)] * aSway, 0.0));\ngl_Position = projectionMatrix * mvPosition;');
    });
    mat.customProgramCacheKey = () => key;
    return mat;
  }

  setWorld(world) {
    this.cache.clear();
    this.clear();
    this.slots = null;
    this.world = world;
    this.key = '';
  }

  clear() {
    for (const k of ['threads', 'drops', 'glints', 'spiders']) {
      const o = this[k];
      if (!o) continue;
      this.group.remove(o);
      o.geometry.dispose();
      this[k] = null;
    }
  }

  geo(web) {
    let g = this.cache.get(web);
    if (!g) this.cache.set(web, (g = webGeometry(web)));
    return g;
  }

  /** The batch of the webs in reach (`list`: [{ web, slot }]), as much dew on each as it holds. */
  rebuild(list) {
    this.clear();
    this.stats.rebuilds++;
    let nSeg = 0, nDrop = 0, nSpider = 0;
    const parts = list.map(({ web }) => {
      const g = this.geo(web);
      let drops = Math.round(g.drops.length * Math.min(1, web.dew ?? 0));
      if (drops <= 3) drops = 0;
      nSeg += g.pos.length / 6;
      nDrop += drops;
      if (web.spider) nSpider++;
      return { g, drops };
    });
    if (nSeg) {
      const pos = new Float32Array(nSeg * 12), b = new Float32Array(nSeg * 12);
      const side = new Float32Array(nSeg * 4), edge = new Float32Array(nSeg * 4), sw = new Float32Array(nSeg * 4), swb = new Float32Array(nSeg * 4), wi = new Float32Array(nSeg * 4);
      const idx = new Uint32Array(nSeg * 6);
      let s = 0;
      list.forEach(({ slot }, li) => {
        const P = parts[li].g.pos, S = parts[li].g.sway;
        for (let k = 0; k < P.length / 6; k++, s++) {
          // 4 vertices: at A (−, +), at B (+, −); each knows the other end (B's own "side" is
          // measured from B to A, so its signs are swapped to stay on the same edge)
          for (let v = 0; v < 4; v++) {
            const atB = v >= 2;
            const o = s * 4 + v;
            const me = atB ? 3 : 0, other = atB ? 0 : 3;
            pos[o * 3] = P[k * 6 + me]; pos[o * 3 + 1] = P[k * 6 + me + 1]; pos[o * 3 + 2] = P[k * 6 + me + 2];
            b[o * 3] = P[k * 6 + other]; b[o * 3 + 1] = P[k * 6 + other + 1]; b[o * 3 + 2] = P[k * 6 + other + 2];
            side[o] = v === 0 || v === 2 ? -1 : 1;
            edge[o] = atB ? -side[o] : side[o];
            sw[o] = S[k * 2 + (atB ? 1 : 0)];
            swb[o] = S[k * 2 + (atB ? 0 : 1)];
            wi[o] = slot;
          }
          // (A−, A+ and, B's side flipped, B at its "−" lies on A+'s edge: A− A+ B− / A− B− B+)
          idx.set([s * 4, s * 4 + 1, s * 4 + 2, s * 4, s * 4 + 2, s * 4 + 3], s * 6);
        }
      });
      const tg = new THREE.BufferGeometry();
      tg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      tg.setAttribute('aB', new THREE.BufferAttribute(b, 3));
      tg.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
      tg.setAttribute('aEdge', new THREE.BufferAttribute(edge, 1));
      tg.setAttribute('aSway', new THREE.BufferAttribute(sw, 1));
      tg.setAttribute('aSwayB', new THREE.BufferAttribute(swb, 1));
      tg.setAttribute('aWeb', new THREE.BufferAttribute(wi, 1));
      tg.setIndex(new THREE.BufferAttribute(idx, 1));
      this.threads = new THREE.Mesh(tg, this.threadMat);
      cullStatic(this.threads, WEB_PAD);
      this.threads.renderOrder = 5;
      this.group.add(this.threads);
    }
    if (nDrop) {
      const geo = this.dropGeo.clone();
      const sw = new Float32Array(nDrop), wi = new Float32Array(nDrop), seed = new Float32Array(nDrop), gp = new Float32Array(nDrop * 3);
      const drops = new THREE.InstancedMesh(geo, this.dropMat, nDrop);
      const m = new THREE.Matrix4();
      let k = 0;
      list.forEach(({ web, slot }, li) => {
        const { g, drops: n } = parts[li];
        const rand = rng((web.seed ?? 1) + 7);
        // (a big web's beads are bigger: a giant's silk)
        const big = Math.max(1, Math.sqrt(web.radius / 0.35));
        for (let j = 0; j < n; j++, k++) {
          const d = g.drops[j];
          const r = (0.0012 + 0.0018 * rand()) * big;
          m.makeScale(r, r * 1.15, r).setPosition(d.p[0], d.p[1] - r * 0.3, d.p[2]);
          drops.setMatrixAt(k, m);
          sw[k] = d.s;
          wi[k] = slot;
          seed[k] = rand();
          gp[k * 3] = d.p[0];
          gp[k * 3 + 1] = d.p[1] - r * 0.3;
          gp[k * 3 + 2] = d.p[2];
        }
      });
      geo.setAttribute('aSway', new THREE.InstancedBufferAttribute(sw, 1));
      geo.setAttribute('aWeb', new THREE.InstancedBufferAttribute(wi, 1));
      cullStatic(drops, WEB_PAD);
      this.drops = drops;
      this.group.add(drops);
      const pg = new THREE.BufferGeometry();
      pg.setAttribute('position', new THREE.BufferAttribute(gp, 3));
      pg.setAttribute('aSway', new THREE.BufferAttribute(sw.slice(), 1));
      pg.setAttribute('aWeb', new THREE.BufferAttribute(wi.slice(), 1));
      pg.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
      this.glints = new THREE.Points(pg, this.glintMat);
      cullStatic(this.glints, WEB_PAD);
      this.glints.renderOrder = 6;
      this.group.add(this.glints);
    }
    // (the spider's shape its file's: render/coverFigures.js; the scene waits on it)
    if (nSpider) this.spiderGeo ??= coverGeometry('spider', 'spider');
    if (nSpider && this.spiderGeo) {
      const geo = this.spiderGeo.clone();
      const sp = new THREE.InstancedMesh(geo, this.spiderMat, nSpider);
      const wi = new Float32Array(nSpider), sw = new Float32Array(nSpider).fill(1);
      const m = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), S = new THREE.Vector3();
      let k = 0;
      for (const { web, slot } of list) {
        if (!web.spider) continue;
        Z.set(web.n[0], web.n[1], web.n[2]).normalize();
        Y.set(0, 1, 0).addScaledVector(Z, -Z.y);
        if (Y.lengthSq() < 1e-4) Y.set(1, 0, 0);
        Y.normalize();
        X.crossVectors(Y, Z);
        const big = web.big ? Math.max(1, web.radius / 0.35) : 1;
        m.makeBasis(X, Y, Z).scale(S.set(big, big, big)).setPosition(web.p[0], web.p[1], web.p[2]);
        sp.setMatrixAt(k, m);
        wi[k++] = slot;
      }
      geo.setAttribute('aWeb', new THREE.InstancedBufferAttribute(wi, 1));
      geo.setAttribute('aSway', new THREE.InstancedBufferAttribute(sw, 1));
      cullStatic(sp, WEB_PAD);
      this.spiders = sp;
      this.group.add(sp);
    }
    this.stats.segments = nSeg;
    this.stats.drops = nDrop;
    this.stats.webs = list.length;
    this.stats.drawCalls = (nSeg ? 1 : 0) + (nDrop ? 2 : 0) + (nSpider ? 1 : 0);
  }

  /**
   * Every frame: which webs are in reach, their fade and sway. `light` 0..1: the scene's light;
   * `cam` the camera (world-local [x, y, z]); `sun` { dir (towards it, world), color }; `res` the
   * view's size (px).
   */
  update(dt, light = 1, cam = null, sun = null, res = null) {
    const w = this.world;
    this.time += dt;
    this.U.uTime.value = this.time;
    this.U.uLight.value = Math.min(1, light);
    if (sun?.dir) this.sun.copy(sun.dir).normalize();
    if (sun?.color) this.U.uSunCol.value.copy(sun.color);
    if (res) this.U.uRes.value.set(res[0], res[1]);
    if (!w?.webs?.length || !cam) {
      if (this.key) {
        this.clear();
        this.key = '';
      }
      return;
    }
    const step = Math.min(dt, 0.1);
    // the webs in reach, nearest first
    const near = [];
    for (const web of w.webs) {
      if (!web.ok || web.burnt) continue;
      // (a torn one's remains a while, fading: TORN_S)
      const age = web.torn ? (w.time ?? 0) - (web.tornAt ?? -1e9) : 0;
      if (web.torn && !(age < TORN_S)) continue;
      const k = Math.max(1, web.radius / 0.35);
      const far = WEB_FADE[1] * k;
      const d = Math.max(0, Math.hypot(web.p[0] - cam[0], web.p[1] - cam[1], web.p[2] - cam[2]) - web.radius);
      if (d < far) near.push({ web, d, fade: Math.min(1, Math.max(0, (far - d) / ((WEB_FADE[1] - WEB_FADE[0]) * k))) * (web.torn ? 1 - age / TORN_S : 1) });
    }
    near.sort((a, b) => a.d - b.d);
    if (near.length > MAX_WEBS) near.length = MAX_WEBS;
    // (each keeps its slot while it stays in reach)
    const slots = (this.slots ??= new Map());
    const inReach = new Set(near.map((n) => n.web));
    for (const web of [...slots.keys()]) if (!inReach.has(web)) slots.delete(web);
    const used = new Set(slots.values());
    for (const n of near) {
      if (slots.has(n.web)) continue;
      let s = 0;
      while (used.has(s)) s++;
      slots.set(n.web, s);
      used.add(s);
    }
    let key = '';
    for (const n of near) key += slots.get(n.web) + ':' + (n.web.seed ?? 0) + ':' + Math.round(Math.min(1, n.web.dew ?? 0) * 8) + (n.web.torn ? 't' : '') + ',';
    if (key !== this.key) {
      this.key = key;
      this.rebuild(near.map((n) => ({ web: n.web, slot: slots.get(n.web) })));
    }
    const off = this.U.uOff.value, fade = this.U.uFade.value;
    fade.fill(0);
    for (const n of near) {
      const s = slots.get(n.web);
      const o = stepWebSway(n.web, step, this.time);
      off[s].set(o[0], o[1], o[2]);
      fade[s] = n.fade;
    }
    if (this.glints) this.glints.visible = light > 0.15;
  }
}
