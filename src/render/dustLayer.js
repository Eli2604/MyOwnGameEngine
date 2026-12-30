import * as THREE from 'three';
import { matUnique } from './materials.js';
import { patchShader } from './shaderPatch.js';
import { particlesFor } from './particles.js';
import { LAYER_KINDS, DUST_LAYER_TIERS, layPending, patchCover } from '../sim/dustLayer.js';
import { dustAt } from '../sim/groundDust.js';
import { setSettleUniforms } from './settleCover.js';

/**
 * Dust, sand and snow settled on things, drawn by level of detail (PLAN3 EW; sim/dustLayer.js):
 *
 *  - close up (within the tier's near: render/quality.js `dustLayer`) a patch is a live layer: its cells'
 *    tops as strips of quads (a step's riser left bare: the voxels' own face shows), each vertex lifted by
 *    the thickness there (× a few, so a wiped edge is a step you see) and lit by the slope of it; its
 *    opacity by the thickness (1 − e^(−t / the kind's opaque mm)): a cleared spot shows what is under it,
 *    the thinning round it the stone's colour coming through. The thickness is a texture (one byte a cell,
 *    √t) uploaded when the patch changed: one draw a patch;
 *  - fading out to its near the live layer gives way to the baked cover (render/settleCover.js: the
 *    patch's own mean cover over its area in the materials' mask), and far off that is all there is;
 *  - what is lifted (the patch's puffs) rises as a little cloud of the shared particles' dust, and the
 *    shared dust volume (sim/groundDust.js, drawn by render/groundDust.js and the media pass, lit by the
 *    torches and a torch's beam) carries the rest;
 *  - what lies under the dust (a `dustMap` prop: a treasure map) is drawn under the layer: it shows as the
 *    layer thins over it.
 *
 * The baked cover's uniforms are set here each frame (settleFrame): the scene's cover (w.dustLayer.cover,
 * or the shared snow's on what is out in it), the nearest four patches' areas with their own cover.
 */
const TMAX = 8; // mm: the texture's range (√ coded)
const LIFT = 0.0035; // m: the layer over the surface it lies on (over the voxels' own top, a map's paper)
const EXAG = 3.5; // × its thickness drawn (2 mm of dust: 7 mm: a wiped edge reads)

const DUST_VERT_HEAD = /* glsl */ `
uniform sampler2D tDustT;
uniform vec4 uDustP;   // x TMAX mm, y m drawn a mm, z, w a texel's uv
uniform vec2 uDustCell; // m a cell
attribute vec2 aDustUv;
varying float vDustT;
varying vec2 vDustUv;
float dustT(vec2 uv) { float v = texture2D(tDustT, uv).r; return v * v * uDustP.x; }
`;
const DUST_FRAG_HEAD = /* glsl */ `
uniform vec4 uDustF;   // x opaque mm, y fade (live 0..1), z, w the grid's cells (x, z)
varying float vDustT;
varying vec2 vDustUv;
float dustH(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
`;

function dustPatch(U) {
  return function (shader) {
    Object.assign(shader.uniforms, U);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${DUST_VERT_HEAD}`)
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
{
  // the layer's slope: a wiped edge, a print, a heap lit as it leans
  vec2 du = vec2(uDustP.z, 0.0), dv = vec2(0.0, uDustP.w);
  float hx = (dustT(aDustUv + du) - dustT(aDustUv - du)) * uDustP.y / (2.0 * uDustCell.x);
  float hz = (dustT(aDustUv + dv) - dustT(aDustUv - dv)) * uDustP.y / (2.0 * uDustCell.y);
  objectNormal = normalize(vec3(-hx, 1.0, -hz));
}`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
{
  float t = dustT(aDustUv);
  transformed.y += ${LIFT.toFixed(4)} + t * uDustP.y;
  vDustT = t;
  vDustUv = aDustUv;
}`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${DUST_FRAG_HEAD}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  // (as thick as it is, hiding what is under it; a grain of its own, finer than a cell)
  vec2 g = vDustUv * uDustF.zw;
  float grain = dustH(floor(g * 6.0)) * 0.5 + dustH(floor(g * 23.0)) * 0.5;
  float a = 1.0 - exp(-vDustT * (0.8 + 0.4 * grain) / uDustF.x);
  diffuseColor.rgb *= 0.86 + 0.28 * grain;
  diffuseColor.a *= a * uDustF.y;
  if (diffuseColor.a < 0.01) discard;
}`,
      );
  };
}

/** The treasure map's parchment drawn (a canvas: coast, hills, woods, a dotted way to a cross, a compass rose). */
export function drawTreasureMap(seed = 17, W = 512, H = 364) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  let s = seed >>> 0 || 1;
  const r = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  // the parchment: warm, blotched, darker at its torn edges
  g.fillStyle = '#d6bd8a';
  g.fillRect(0, 0, W, H);
  for (let k = 0; k < 90; k++) {
    g.fillStyle = `rgba(${120 + r() * 60 | 0},${85 + r() * 40 | 0},${40 + r() * 20 | 0},${0.04 + r() * 0.07})`;
    g.beginPath();
    g.arc(r() * W, r() * H, 8 + r() * 50, 0, Math.PI * 2);
    g.fill();
  }
  const edge = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.62);
  edge.addColorStop(0, 'rgba(90,55,20,0)');
  edge.addColorStop(1, 'rgba(70,40,15,0.75)');
  g.fillStyle = edge;
  g.fillRect(0, 0, W, H);
  // the island: a coast by noise round its middle, hatched sea along it
  const cx = W * 0.48, cy = H * 0.52, R0 = Math.min(W, H) * 0.3;
  const pts = [];
  const ph = [r() * 6, r() * 6, r() * 6];
  for (let k = 0; k <= 96; k++) {
    const a = (k / 96) * Math.PI * 2;
    const rr = R0 * (1 + 0.22 * Math.sin(a * 3 + ph[0]) + 0.12 * Math.sin(a * 7 + ph[1]) + 0.06 * Math.sin(a * 13 + ph[2]));
    pts.push([cx + Math.cos(a) * rr * 1.35, cy + Math.sin(a) * rr]);
  }
  g.strokeStyle = 'rgba(60,40,25,0.55)';
  g.lineWidth = 1;
  for (let ring = 1; ring <= 3; ring++) {
    g.beginPath();
    pts.forEach(([x, y], k) => {
      const dx = x - cx, dy = y - cy, f = 1 + ring * 0.07;
      k ? g.lineTo(cx + dx * f, cy + dy * f) : g.moveTo(cx + dx * f, cy + dy * f);
    });
    g.stroke();
  }
  g.fillStyle = 'rgba(190,160,100,0.5)';
  g.strokeStyle = '#3b2414';
  g.lineWidth = 3;
  g.beginPath();
  pts.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  g.fill();
  g.stroke();
  // hills and woods
  g.lineWidth = 2;
  for (let k = 0; k < 9; k++) {
    const x = cx - R0 * 0.7 + r() * R0 * 1.2, y = cy - R0 * 0.45 + r() * R0 * 0.5;
    g.beginPath();
    g.moveTo(x - 12, y + 8);
    g.lineTo(x, y - 10);
    g.lineTo(x + 12, y + 8);
    g.stroke();
  }
  for (let k = 0; k < 14; k++) {
    const x = cx - R0 * 0.2 + r() * R0 * 0.9, y = cy + R0 * 0.05 + r() * R0 * 0.45;
    g.beginPath();
    g.arc(x, y, 5, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.moveTo(x, y + 5);
    g.lineTo(x, y + 10);
    g.stroke();
  }
  // the way: dotted from the shore to the cross
  const way = [[cx - R0 * 1.25, cy + R0 * 0.5], [cx - R0 * 0.7, cy + R0 * 0.25], [cx - R0 * 0.2, cy + R0 * 0.45], [cx + R0 * 0.25, cy + R0 * 0.05], [cx + R0 * 0.55, cy - R0 * 0.25]];
  g.setLineDash([7, 7]);
  g.strokeStyle = '#7a1f10';
  g.lineWidth = 3;
  g.beginPath();
  way.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.stroke();
  g.setLineDash([]);
  const [xx, xy] = way[way.length - 1];
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(xx - 14, xy - 14);
  g.lineTo(xx + 14, xy + 14);
  g.moveTo(xx + 14, xy - 14);
  g.lineTo(xx - 14, xy + 14);
  g.stroke();
  // a compass rose
  const rx = W * 0.86, ry = H * 0.2;
  g.strokeStyle = '#3b2414';
  g.fillStyle = '#3b2414';
  g.lineWidth = 2;
  g.beginPath();
  g.arc(rx, ry, 30, 0, Math.PI * 2);
  g.stroke();
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2;
    g.beginPath();
    g.moveTo(rx + Math.cos(a) * 40, ry + Math.sin(a) * 40);
    g.lineTo(rx + Math.cos(a + 0.4) * 9, ry + Math.sin(a + 0.4) * 9);
    g.lineTo(rx + Math.cos(a - 0.4) * 9, ry + Math.sin(a - 0.4) * 9);
    g.closePath();
    k === 3 ? g.fill() : g.stroke();
  }
  g.font = 'italic 26px Georgia, serif';
  g.fillText('N', rx - 8, ry - 46);
  g.font = 'italic 30px Georgia, serif';
  g.fillText('Insula Draconis', W * 0.08, H * 0.13);
  const T = new THREE.CanvasTexture(c);
  T.colorSpace = THREE.SRGBColorSpace;
  T.anisotropy = 4;
  return T;
}

export class DustLayerRenderer {
  constructor(parent) {
    this.root = new THREE.Group();
    this.root.name = 'dustLayer';
    parent?.add(this.root);
    this.items = new Map(); // patch -> { mesh, tex, data, U, version, geomV }
    this.maps = []; // the hidden things' meshes
    this.tier = DUST_LAYER_TIERS.medium;
    this.world = null;
    this.airDust = 0;
    this.stats = { live: 0, verts: 0, uploads: 0, puffs: 0, ms: 0 };
    this._coverT = 0;
  }

  setTier(level) {
    this.tier = DUST_LAYER_TIERS[level] ?? DUST_LAYER_TIERS.medium;
  }

  setWorld(w) {
    this.clear();
    this.world = w;
    this.mapsBuilt = false;
  }

  clear() {
    for (const it of this.items.values()) this.drop(it);
    this.items.clear();
    for (const m of this.maps) {
      this.root.remove(m);
      m.geometry.dispose();
      m.material.map?.dispose();
      m.material.dispose();
    }
    this.maps = [];
    setSettleUniforms({ amount: 0 });
  }

  drop(it) {
    this.root.remove(it.mesh);
    it.mesh.geometry.dispose();
    it.mesh.material.dispose();
    it.tex.dispose();
  }

  /** The patch's strips: its cells' tops, a vertex pair at each edge of a run of the same height. */
  geometry(P) {
    const { nx, nz, cell, base } = P;
    const pos = [], uv = [], idx = [];
    let v = 0;
    for (let j = 0; j < nz; j++) {
      const z0 = P.z0 + j * cell, z1 = z0 + cell;
      let prev = -1; // the vertex pair at this row's current edge, or -1
      let prevB = NaN;
      for (let i = 0; i < nx; i++) {
        const k = i + nx * j;
        const b = base[k];
        if (!(b === b)) {
          prev = -1;
          continue;
        }
        const x0 = P.x0 + i * cell, x1 = x0 + cell;
        if (prev < 0 || prevB !== b) {
          pos.push(x0, b, z0, x0, b, z1);
          uv.push(i / nx, j / nz, i / nx, (j + 1) / nz);
          prev = v;
          v += 2;
        }
        pos.push(x1, b, z0, x1, b, z1);
        uv.push((i + 1) / nx, j / nz, (i + 1) / nx, (j + 1) / nz);
        idx.push(prev, prev + 1, v, v, prev + 1, v + 1);
        prev = v;
        prevB = b;
        v += 2;
      }
    }
    const G = new THREE.BufferGeometry();
    G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    G.setAttribute('aDustUv', new THREE.Float32BufferAttribute(uv, 2));
    G.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, k) => (k % 3 === 1 ? 1 : 0)), 3));
    G.setIndex(v > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
    G.computeBoundingSphere();
    G.boundingSphere.radius += 0.05;
    return G;
  }

  build(P) {
    const data = new Uint8Array(P.nx * P.nz);
    const tex = new THREE.DataTexture(data, P.nx, P.nz, THREE.RedFormat, THREE.UnsignedByteType);
    tex.magFilter = tex.minFilter = THREE.LinearFilter;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.generateMipmaps = false;
    const K = LAYER_KINDS[P.kind];
    const U = {
      tDustT: { value: tex },
      uDustP: { value: new THREE.Vector4(TMAX, EXAG / 1000, 1 / P.nx, 1 / P.nz) },
      uDustCell: { value: new THREE.Vector2(P.cell, P.cell) },
      uDustF: { value: new THREE.Vector4(K.opaque, 1, P.nx, P.nz) },
    };
    const m = matUnique('plaster', { color: P.color, rough: 1, maps: false, vary: 0, settle: 0, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    patchShader(m, 'dustLayer', dustPatch(U));
    // (the WebGPU path's port reads the patch's uniforms from here: render/tslMaterials.js dustSurface; not enumerable)
    Object.defineProperty(m.userData, 'dustU', { value: { ...U, lift: LIFT }, configurable: true });
    const mesh = new THREE.Mesh(this.geometry(P), m);
    mesh.name = `dustLayer:${P.label}`;
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.renderOrder = 2;
    this.root.add(mesh);
    const it = { P, mesh, tex, data, U, version: -1, geomV: P.geomV, cells: P.nx * P.nz, cover: 0, coverV: -1 };
    this.items.set(P, it);
    this.stats.verts += mesh.geometry.attributes.position.count;
    return it;
  }

  /** The texture from the patch's thickness (√ coded, a byte a cell). */
  upload(it) {
    const { t } = it.P;
    const d = it.data;
    for (let k = 0; k < t.length; k++) d[k] = Math.round(Math.sqrt(Math.min(1, Math.max(0, t[k]) / TMAX)) * 255);
    it.tex.needsUpdate = true;
    it.version = it.P.version;
    this.stats.uploads++;
  }

  /** The hidden things (a dustMap prop: the treasure map) drawn under the layer, once. */
  buildMaps(w) {
    this.mapsBuilt = true;
    for (const pr of w.props ?? []) {
      if (pr.type !== 'dustMap') continue;
      const T = drawTreasureMap(pr.seed ?? 17);
      const m = matUnique('paper', { color: [0.95, 0.93, 0.88], rough: 0.88, settle: 0, map: T, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
      const g = new THREE.PlaneGeometry(pr.w ?? 0.6, pr.l ?? 0.42);
      g.rotateX(-Math.PI / 2);
      // (read from the altar's front, −z: its top towards +z)
      g.rotateY(Math.PI);
      const mesh = new THREE.Mesh(g, m);
      mesh.position.set(pr.p[0], pr.p[1] + 0.0018, pr.p[2]);
      mesh.rotation.y = -(pr.heading ?? 0);
      mesh.receiveShadow = true;
      mesh.name = 'dustMap';
      this.root.add(mesh);
      this.maps.push(mesh);
    }
  }

  /**
   * Each frame: the patches near the eye drawn live (their textures uploaded when they changed), the
   * rest baked; the baked cover's uniforms; what was lifted as puffs of the shared particles. cam: the
   * eye ([x, y, z] in the world's frame); o: { weather, indoor }.
   */
  update(cam, dt = 1 / 60, o = {}) {
    const w = this.world;
    const t0 = performance.now();
    const L = w ? layPending(w) : null;
    if (w && !this.mapsBuilt && w.props) this.buildMaps(w);
    const rects = [];
    let live = 0;
    if (L?.patches.length && cam) {
      const near = this.tier.near ?? 7;
      for (const P of L.patches) {
        const dx = Math.max(P.x0 - cam[0], 0, cam[0] - P.x1), dz = Math.max(P.z0 - cam[2], 0, cam[2] - P.z1);
        const dy = Math.max(P.y0 - cam[1], 0, cam[1] - P.y1 - 2);
        const d = Math.hypot(dx, dy, dz);
        const f = near > 0 ? Math.max(0, Math.min(1, (near - d) / (near * 0.25))) : 0;
        let it = this.items.get(P);
        if (f > 0) {
          if (it && (it.geomV !== P.geomV || it.cells !== P.nx * P.nz)) {
            this.drop(it);
            this.items.delete(P);
            it = null;
          }
          if (!it) it = this.build(P);
          if (it.version !== P.version) this.upload(it);
          it.U.uDustF.value.y = f;
          it.mesh.visible = true;
          live++;
        } else if (it) it.mesh.visible = false;
        // its own cover from afar (a few times a second)
        const C = (this._cov ??= new Map());
        let c = C.get(P);
        if (!c || (c.v !== P.version && performance.now() - c.at > 400)) C.set(P, (c = { cover: patchCover(P), v: P.version, at: performance.now() }));
        rects.push({ x0: P.x0, z0: P.z0, x1: P.x1, z1: P.z1, y0: P.y0, y1: P.y1, cover: c.cover, live: f, d });
      }
      rects.sort((a, b) => a.d - b.d);
    }
    this.settleFrame(w, L, rects.slice(0, 4), o);
    // what was lifted: a little cloud of the shared particles' dust (the volume has the rest)
    if (L?.puffs.length) {
      const fx = particlesFor(this.root);
      let n = 0;
      const cap = this.tier.puffs ?? 24;
      while (L.puffs.length && n < cap) {
        const q = L.puffs.shift();
        if (!fx) continue;
        const count = Math.max(2, Math.min(8, Math.round(Math.sqrt(q.kg * 4e6))));
        fx.emit('dust', { pos: q.p, vel: q.v, count, size: 0.05, grow: 7, life: [3, 6.5], color: q.color, alpha: 1, drag: 2.2, accel: -0.03, soft: 0.08, jitter: 0.1, spread: 0.03, lod: false });
        n += count;
      }
      if (L.puffs.length > 200) L.puffs.length = 0;
      this.stats.puffs += n;
    }
    // the dust in the air round the eye (the beams' scatter: render/lightBeams.js)
    if (w?.groundDust && cam) {
      const D = dustAt(w, cam, (this._da ??= {}));
      const ahead = o.ahead;
      let rho = D.rho;
      if (ahead) rho = Math.max(rho, dustAt(w, ahead, this._da).rho);
      this.airDust = Math.min(1, rho * 500);
    } else this.airDust = 0;
    this.stats.live = live;
    this.stats.ms = this.stats.ms * 0.9 + (performance.now() - t0) * 0.1;
  }

  /** The baked cover's uniforms: the scene's (or the shared snow's on what is out in it), the nearest patches' own. */
  settleFrame(w, L, rects, o = {}) {
    let kind = L?.cover.kind ?? 'dust', amount = L?.cover.amount ?? 0, color = L?.cover.color ?? LAYER_KINDS.dust.color;
    if (L?.cover.fromSnow && w?.snow?.totals && !o.indoor) {
      // (a scene that asks for it: the shared snow's cover, a couple of times a second: what lies on the ground lies
      // on what stands out in it; not by default: the cars' own snow is sim/carWinter.js's)
      const now = performance.now();
      if (now - this._coverT > 2000) {
        this._coverT = now;
        this._snow = w.snow.totals().cover;
      }
      if (this._snow > 0.05) {
        kind = 'snow';
        amount = Math.min(0.9, this._snow);
        color = LAYER_KINDS.snow.color;
      }
    }
    setSettleUniforms({ kind, amount, color, rects });
  }

  dispose() {
    this.clear();
    this.root.removeFromParent();
  }
}
