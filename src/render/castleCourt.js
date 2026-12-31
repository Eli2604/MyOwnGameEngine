import * as THREE from 'three';
import { material } from './pbr.js';
import { VillageDrawing } from './villageDrawing.js';
import { Parts } from './villageKit.js';
import { MAT } from '../sim/materials.js';
import { F_HIDDEN } from '../sim/world.js';
import { jetPath, bridgeTip } from '../sim/castleCourt.js';
import { mulberry32 } from '../sim/rng.js';
import { patchShader } from './shaderPatch.js';
import { sagAt } from '../sim/lines.js';
import { mat } from './materials.js';
import { cullDynamic } from './culling.js';
import { placePartsId, placeParts, loadPlaceParts, drawnPiece } from './placeParts.js';

/**
 * The castle's court and approach drawn (library/models/castleCourt.json, sim/castleCourt.js; PLAN3 BR),
 * in the castle's frame (the prop's place and heading are the castle's). Its fixed shapes are a library file for the
 * placement's parameters (buildings/parts/castle/court-<key>: render/placeParts.js, made by
 * tools/authoring/makeCastleParts.mjs from the code that drew them; FEAT-491 stage 2), read when a court is drawn:
 *
 *  - the masonry, modelled over its voxels and tied to them as the village's is
 *    (render/villageDrawing.js: it chars, soots, goes as they go): the pond's coping, its lining under the water, the
 *    flagstones round it and up to the fountain wall; the wall itself (plinth, coursed ashlar, pilasters, cornice and
 *    coping, a scallop-shell niche, rosettes) and its lion heads with their bronze pipes; the ditch's revetment walls;
 *    the windlass in the gate passage: the file's pieces a material each, its parts (their names, tints and voxel
 *    boxes: the file's drawing) runs of their triangles;
 *  - lily pads and two flowers on the pond (the file's);
 *  - the drawbridge on its hinge (the file's planks, timbers and iron), turned as the simulation turns it; charring as
 *    its voxels char, gone when they have burnt; the chains (the file's link, laid along their sag each frame) from it up
 *    into the gatehouse, wound in as it rises (taut moving, a little slack resting); the windlass's wheel turning;
 *
 * and, its own, what follows the simulation:
 *
 *  - the water's jets: a stream along each arc the sim throws (its water streaming along it), spray shed from it, the
 *    splash where it comes down (the ripples are the pond's own: sim/wading.js rings);
 *  - an old tree's hollow (models/tree.js ancientOak: t.hollow), a dark opening in its bole, sized by the world's tree.
 *
 * A parameter set no maker has made a file for draws the jets, the bridge's motion and the hollows only (its masonry
 * shows as its voxels) and warns: node tools/authoring/makeCastleParts.mjs makes one for every set the scenes place.
 */

/** A soft round dot (the spray's drops). */
/** The splash of a jet on the pond: its radius (m) on the water. */
export const SPLASH_R = 0.45;
const fr = (v) => v - Math.floor(v);
const spH = (x, y) => fr(Math.sin(x * 127.1 + y * 311.7) * 43758.5453);
function spN(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const a = spH(ix, iy), b = spH(ix + 1, iy), c = spH(ix, iy + 1), d = spH(ix + 1, iy + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
const sst = (e0, e1, x) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
/**
 * How white the splash is at (x, z) m from where the jet lands, at time t (s), seed its own (the
 * shader's spCover, mirrored for the tests): churned, broken white water at its foot; three rings
 * running out from it, each broken along its round and fading as it spreads; flecks of foam
 * between; nothing at its rim (no disc's edge).
 */
export function splashCover(x, z, t, seed = 0) {
  const qx = x / (2 * SPLASH_R), qz = z / (2 * SPLASH_R);
  const r = Math.hypot(qx, qz) * 2;
  if (r >= 1) return 0;
  const ang = Math.atan2(qz, qx);
  const n = spN(qx * 14 + seed * 7, qz * 14 + t * 3) * 0.6 + spN(qx * 31 - t * 2, qz * 31 - seed) * 0.4;
  const core = (1 - sst(0.1, 0.34, r)) * sst(0.42, 0.6, n + 0.08 * (1 - r));
  let rings = 0;
  for (let k = 0; k < 3; k++) {
    const ph = fr(t * 0.9 + k / 3 + seed);
    const rr = 0.16 + 0.78 * ph, w = 0.035 + 0.03 * ph;
    const broken = sst(0.3, 0.62, spN(ang * 4 + k * 3.1 + seed * 11, ph * 3 + k));
    rings += Math.exp(-(((r - rr) / w) ** 2)) * (1 - ph) * broken;
  }
  const flecks = sst(0.7, 0.88, spN(qx * 45 + seed * 3 + t * 0.5, qz * 45)) * (1 - sst(0.3, 0.9, r));
  return Math.min(1, Math.max(core, rings * 0.75, flecks * 0.6)) * (1 - sst(0.85, 1, r));
}
const SPLASH_GLSL = /* glsl */ `
uniform float uSpT, uSpSeed;
varying vec2 vSpQ;
float spH(vec2 p) { return fract(sin(p.x * 127.1 + p.y * 311.7) * 43758.5453); }
float spN(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = spH(i), b = spH(i + vec2(1.0, 0.0)), c = spH(i + vec2(0.0, 1.0)), d = spH(i + vec2(1.0, 1.0));
  return a + (b - a) * f.x + (c - a) * f.y + (a - b - c + d) * f.x * f.y;
}
float spCover(vec2 q, float t, float seed) {
  float r = length(q) * 2.0;
  if (r >= 1.0) return 0.0;
  float ang = atan(q.y, q.x);
  float n = spN(q * 14.0 + vec2(seed * 7.0, t * 3.0)) * 0.6 + spN(q * 31.0 - vec2(t * 2.0, seed)) * 0.4;
  float core = (1.0 - smoothstep(0.1, 0.34, r)) * smoothstep(0.42, 0.6, n + 0.08 * (1.0 - r));
  float rings = 0.0;
  for (int k = 0; k < 3; k++) {
    float ph = fract(t * 0.9 + float(k) / 3.0 + seed);
    float rr = 0.16 + 0.78 * ph, w = 0.035 + 0.03 * ph;
    float broken = smoothstep(0.3, 0.62, spN(vec2(ang * 4.0 + float(k) * 3.1 + seed * 11.0, ph * 3.0 + float(k))));
    rings += exp(-pow((r - rr) / w, 2.0)) * (1.0 - ph) * broken;
  }
  float flecks = smoothstep(0.7, 0.88, spN(q * 45.0 + vec2(seed * 3.0 + t * 0.5, 0.0))) * (1.0 - smoothstep(0.3, 0.9, r));
  return min(1.0, max(core, max(rings * 0.75, flecks * 0.6))) * (1.0 - smoothstep(0.85, 1.0, r));
}`;
/** The splash's material: lit foam, its cover (spCover) its alpha; userData.uTime its clock. */
function splashMaterial(seed) {
  const m = new THREE.MeshStandardMaterial({ color: 0xf2f6f8, roughness: 0.45, transparent: true, depthWrite: false });
  const uT = { value: 0 }, uS = { value: seed };
  m.userData.uTime = uT;
  patchShader(m, 'castleCourt:310', (sh) => {
    sh.uniforms.uSpT = uT;
    sh.uniforms.uSpSeed = uS;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vSpQ;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvSpQ = vec2(position.x, position.z) / ${(2 * SPLASH_R).toFixed(3)};`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + SPLASH_GLSL)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= spCover(vSpQ, uSpT, uSpSeed);\nif (diffuseColor.a < 0.01) discard;');
  });
  m.customProgramCacheKey = () => 'jet-splash1';
  return m;
}

function dropTexture() {
  if (typeof document === 'undefined' || typeof document.createElement('canvas').getContext !== 'function') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(235,245,255,0.85)');
  g.addColorStop(1, 'rgba(220,235,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 32, 32);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Streaks of water along a jet (u along it): bright threads and gaps, scrolled as it flows. */
function streamTexture() {
  if (typeof document === 'undefined' || typeof document.createElement('canvas').getContext !== 'function') return null;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const x = c.getContext('2d');
  x.fillStyle = 'rgb(150,150,150)';
  x.fillRect(0, 0, 256, 64);
  for (let k = 0; k < 140; k++) {
    const y = Math.random() * 64, L = 20 + Math.random() * 90, x0 = Math.random() * 256;
    const v = 170 + Math.random() * 85;
    x.strokeStyle = `rgba(${v},${v},${v},${0.35 + Math.random() * 0.5})`;
    x.lineWidth = 1 + Math.random() * 3;
    x.beginPath();
    x.moveTo(x0, y);
    x.lineTo(x0 + L, y + (Math.random() - 0.5) * 3);
    x.stroke();
    x.beginPath();
    x.moveTo(x0 - 256, y);
    x.lineTo(x0 - 256 + L, y);
    x.stroke();
  }
  for (let k = 0; k < 40; k++) {
    x.fillStyle = `rgba(40,40,40,${0.2 + Math.random() * 0.3})`;
    x.fillRect(Math.random() * 256, Math.random() * 64, 6 + Math.random() * 20, 2 + Math.random() * 6);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** A tube along pts, its radius r(t) (t 0..1 along it), u along it, v round it. */
function sweptTube(pts, r, sides = 10) {
  const curve = new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(...q)));
  const n = 48;
  const frames = curve.computeFrenetFrames(n, false);
  const P = [], N = [], U = [], I = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const c = curve.getPointAt(t);
    const rr = r(t);
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      const nx = Math.cos(a) * frames.normals[i].x + Math.sin(a) * frames.binormals[i].x;
      const ny = Math.cos(a) * frames.normals[i].y + Math.sin(a) * frames.binormals[i].y;
      const nz = Math.cos(a) * frames.normals[i].z + Math.sin(a) * frames.binormals[i].z;
      P.push(c.x + nx * rr, c.y + ny * rr, c.z + nz * rr);
      N.push(nx, ny, nz);
      U.push(t * 3, j / sides);
    }
  }
  for (let i = 0; i < n; i++)
    for (let j = 0; j < sides; j++) {
      const a = i * (sides + 1) + j, b = a + sides + 1;
      I.push(a, b, a + 1, b, b + 1, a + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  g.setIndex(I);
  return g;
}

/**
 * The court's masonry as village parts from its file (render/placeParts.js): each part a run of its material's piece's
 * triangles, its name, tint and voxel box the file's drawing's (tied to their voxels by the drawing).
 */
export function courtParts(S, drawing) {
  const B = new Parts(1);
  const at = new Map(); // piece → its triangles taken so far
  for (const q of drawing?.parts ?? []) {
    const name = `masonry:${q.key}${q.detail ? '.detail' : ''}`;
    const g = drawnPiece(S.get(name), { plain: true });
    if (!g) continue;
    const t0 = at.get(name) ?? 0;
    at.set(name, t0 + q.tris);
    const part = new THREE.BufferGeometry();
    for (const a of ['position', 'normal']) part.setAttribute(a, new THREE.BufferAttribute(g.attributes[a].array.slice(t0 * 9, (t0 + q.tris) * 9), 3));
    B.piece(q.key, part, { tint: q.tint, name: q.name, bind: q.bind ?? null, detail: !!q.detail });
  }
  return B;
}

export class CastleCourtDrawing {
  constructor(pr, world) {
    this.pr = pr;
    this.world = world;
    this.p = pr.params ?? {};
    this.group = new THREE.Group();
    this.group.name = 'castleCourt';
    this.t = 0;
    // (its file, by the placement's parameters: asked for when a court is drawn; read already, it is built at once)
    this.partsId = placePartsId('court', this.p);
    this.built = false;
    if (placeParts(this.partsId)) this.build();
    else this.ready = loadPlaceParts(this.partsId).then(() => this.build());
  }

  /** Its file read: the masonry and carving (village parts, tied to their voxels), the water, the lilies, the bridge, the hollows. */
  build() {
    if (this.built) return;
    this.built = true;
    const F = placeParts(this.partsId) ?? { shapes: new Map(), drawing: null };
    if (!F.drawing) console.warn(`castleCourt: no drawn parts for its parameters (${this.partsId}): node tools/authoring/makeCastleParts.mjs`);
    this.S = F.shapes;
    this.masonry = new CourtMasonry(this.pr, this.world, { parts: courtParts(F.shapes, F.drawing) });
    this.group.add(this.masonry.group);
    this.buildJets();
    this.buildLilies();
    this.buildBridge();
    this.buildHollows();
  }

  /** A piece of its file as drawn (no uv: its materials lay their maps in the object's space), or null. */
  shape(name) {
    return drawnPiece(this.S?.get(name), { uv: false });
  }

  get B() {
    return (this.world?.drawbridges ?? []).find((b) => b.owner === this.pr.owner) ?? null;
  }
  get F() {
    return (this.world?.fountains ?? []).find((f) => f.owner === this.pr.owner) ?? null;
  }

  // ------------------------------------------------------------ the water

  buildJets() {
    const p = this.p;
    const level = 0.0;
    const tex = (this.streamTex ??= streamTexture());
    this.jets = [];
    const mat = new THREE.MeshStandardMaterial({ color: 0xe6f2ff, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.62, depthWrite: false, alphaMap: tex ?? null, map: tex ?? null, emissive: 0x223038, side: THREE.DoubleSide });
    this.jetMat = mat;
    const dropTex = dropTexture();
    for (const s of p.spouts ?? []) {
      const J = jetPath(s, level, 16);
      const g = sweptTube(J.pts, (t) => 0.022 + 0.012 * t + 0.01 * Math.max(0, t - 0.85) * 6, 10);
      const m = new THREE.Mesh(g, mat);
      m.renderOrder = 3;
      m.castShadow = false;
      m.userData.noShadow = true;
      this.group.add(m);
      // the spray (drops shed from the stream) and the splash where it comes down
      const N = 90;
      const pos = new Float32Array(N * 3);
      const drops = [];
      for (let k = 0; k < N; k++) drops.push({ p: [0, -10, 0], v: [0, 0, 0], life: -Math.random() * 0.8 });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.045, map: dropTex, color: 0xeaf4ff, transparent: true, opacity: 0.85, depthWrite: false, sizeAttenuation: true }));
      cullDynamic(pts, { pad: 0.1, below: -9 }); // (the drops in the air; those not shed yet wait 10 m under)
      pts.renderOrder = 4;
      this.group.add(pts);
      // the splash where it lands: broken white water churned at its foot, rings of it running out
      // and breaking up, flecks between (splashCover; a flat white disc was what it was)
      const foam = new THREE.Mesh(new THREE.PlaneGeometry(2 * SPLASH_R, 2 * SPLASH_R).rotateX(-Math.PI / 2), splashMaterial(this.jets.length * 0.37 + 0.11));
      foam.position.set(J.land[0], level + 0.012, J.land[2]);
      foam.renderOrder = 2;
      foam.userData.noShadow = true;
      this.group.add(foam);
      this.jets.push({ s, J, mesh: m, pts, drops, foam });
    }
  }

  stepJets(dt) {
    const on = this.F ? this.F.on !== false : true;
    if (this.jetMat?.map) this.jetMat.map.offset.x -= dt * 1.6;
    for (const j of this.jets) {
      j.mesh.visible = on;
      j.pts.visible = on;
      j.foam.visible = on;
      if (!on) continue;
      j.foam.material.userData.uTime.value = this.t;
      const arr = j.pts.geometry.attributes.position.array;
      const { pts, T, land } = j.J;
      j.drops.forEach((d, k) => {
        d.life -= dt;
        if (d.life <= 0 || d.p[1] < -0.02) {
          // reborn: two in three shed along the stream, the rest thrown up in the splash
          if (k % 3) {
            const u = Math.random() * 0.95;
            const q = pts[Math.min(pts.length - 1, Math.floor(u * (pts.length - 1)))];
            d.p = [q[0] + (Math.random() - 0.5) * 0.03, q[1], q[2] + (Math.random() - 0.5) * 0.03];
            d.v = [j.s.v[0] * (0.95 + Math.random() * 0.1), j.s.v[1] - 9.81 * u * T + (Math.random() - 0.5) * 0.3, j.s.v[2] + (Math.random() - 0.5) * 0.25];
          } else {
            const a = Math.random() * Math.PI * 2, sp = 0.25 + Math.random() * 0.7;
            d.p = [land[0] + Math.cos(a) * 0.05, 0.01, land[2] + Math.sin(a) * 0.05];
            d.v = [Math.cos(a) * sp + j.s.v[0] * 0.15, 0.6 + Math.random() * 1.2, Math.sin(a) * sp];
          }
          d.life = 1.5;
        }
        d.v[1] -= 9.81 * dt;
        for (let e = 0; e < 3; e++) d.p[e] += d.v[e] * dt;
        arr[k * 3] = d.p[0];
        arr[k * 3 + 1] = d.p[1];
        arr[k * 3 + 2] = d.p[2];
      });
      j.pts.geometry.attributes.position.needsUpdate = true;
    }
  }

  /** The lilies on the pond: their pads and the flowers (the file's, made for its jets' splashes). */
  buildLilies() {
    const pads = this.shape('lilies:pads');
    if (!pads) return;
    const pm = new THREE.Mesh(pads, material('moss', { scale: 0.25, color: [0.75, 1.0, 0.6], space: 'object' }));
    pm.receiveShadow = true;
    this.group.add(pm);
    const flowers = this.shape('lilies:flowers');
    if (flowers) this.group.add(new THREE.Mesh(flowers, mat('foliage', { color: 0xf6e4ec, rough: 0.6, emissive: 0x241a1e })));
  }

  // ------------------------------------------------------------ the drawbridge

  buildBridge() {
    const p = this.p;
    if (!p.L || !this.shape('bridge:wood')) return;
    // (its pivot at the hinge, its deck out along -x of the castle's frame: turned so x runs out)
    this.pivot = new THREE.Group();
    this.pivot.position.set(p.gx0, 0, 0);
    const leaf = new THREE.Group();
    leaf.rotation.y = Math.PI; // (its frame's x out of the gate: the castle's -x)
    this.pivot.add(leaf);
    this.bridgeMats = {
      wood: material('timberPlanks', { scale: 0.3, color: [0.92, 0.84, 0.76], space: 'object' }),
      beams: material('timberBeam', { scale: 0.5, color: [0.8, 0.72, 0.64], space: 'object' }),
      iron: material('wroughtIron', { scale: 0.5, space: 'object' }),
    };
    this.bridgeTint = Object.fromEntries(Object.entries(this.bridgeMats).map(([k, m]) => [k, m.userData.pbrUniforms.uPbrTint.value.clone()]));
    for (const k of ['wood', 'beams', 'iron']) {
      const m = new THREE.Mesh(this.shape(`bridge:${k}`), this.bridgeMats[k]);
      m.castShadow = true;
      m.receiveShadow = true;
      leaf.add(m);
    }
    this.group.add(this.pivot);
    // the chains: links from the eye plates up to the holes in the gatehouse's face
    const link = this.shape('chain:link');
    this.linkN = 90;
    this.chains = [0, 1].map(() => {
      const m = new THREE.InstancedMesh(link, this.bridgeMats.iron, this.linkN);
      m.castShadow = true;
      cullDynamic(m, { pad: 0.05 }); // (the chain's links as the bridge stands)
      this.group.add(m);
      return m;
    });
    // the holes the chains go in by, ringed with iron, dark inside; the windlass's drum and wheel
    this.group.add(new THREE.Mesh(this.shape('holes:iron'), this.bridgeMats.iron));
    const hd = new THREE.Mesh(this.shape('hole:dark'), new THREE.MeshBasicMaterial({ color: 0x050403 }));
    for (const z of [-p.bw / 2 + 0.2, p.bw / 2 - 0.2]) {
      const h = hd.clone();
      h.position.set(p.gx0 - 0.025, p.gh + 2.5, z);
      this.group.add(h);
    }
    const zc = -p.gateWidth / 2 + 0.3;
    this.wheel = new THREE.Group();
    this.wheel.position.set(p.wx, 0.85, zc);
    const wheelMesh = new THREE.Mesh(this.shape('wheel:beams'), this.bridgeMats.beams);
    wheelMesh.castShadow = true;
    this.wheel.add(wheelMesh);
    // (the chain wound on the drum)
    this.wheel.add(new THREE.Mesh(this.shape('wheel:iron'), this.bridgeMats.iron));
    this.group.add(this.wheel);
  }

  stepBridge() {
    const p = this.p;
    if (!this.pivot) return;
    const B = this.B;
    const ang = B ? B.angle : p.raised ? Math.PI / 2 : 0;
    this.pivot.rotation.z = -ang;
    this.wheel.rotation.x = ang * 6;
    const gone = B?.state === 'burnt';
    this.pivot.visible = !gone;
    for (const c of this.chains) c.visible = !gone;
    // charring: as its voxels char (its deck's when down, its standing leaf's when up)
    const w = this.world;
    if (B && w && (this.charT = (this.charT ?? 0) - 1) <= 0) {
      this.charT = 20;
      const d = w.doors?.[B.state === 'up' ? B.upd : B.deck];
      let ch = 0, n = 0;
      for (const i of d?.voxels ?? []) if (w.mat[i] && w.doorTag[i]) (ch += w.char[i]), n++;
      for (const st of d?.saved ?? []) (ch += st.char), n++;
      const c = n ? ch / n : 0;
      for (const k of ['wood', 'beams']) this.bridgeMats[k].userData.pbrUniforms.uPbrTint.value.copy(this.bridgeTint[k]).multiplyScalar(1 - 0.85 * c);
    }
    if (gone) return;
    // the chains: from each eye plate up to its hole, the links along a slight sag
    const L = p.L - 0.25;
    const c = Math.cos(ang), s = Math.sin(ang);
    const tipX = p.gx0 - c * L + 0.28 * s, tipY = s * L + 0.28 * c;
    const moving = B && (B.state === 'raising' || B.state === 'lowering');
    const sag = moving ? 0.03 : 0.12;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3();
    [-1, 1].forEach((sd, ci) => {
      const z = sd * (p.bw / 2 - 0.2);
      const a = [tipX, tipY, z + sd * 0.05], b = [p.gx0 - 0.03, p.gh + 2.5, z];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n = Math.min(this.linkN, Math.max(2, Math.round(len / 0.085)));
      const dir = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const M = this.chains[ci];
      for (let k = 0; k < this.linkN; k++) {
        if (k >= n) {
          M.setMatrixAt(k, m.makeScale(0, 0, 0));
          continue;
        }
        const t = (k + 0.5) / n;
        const sp = sagAt(a, b, sag, t);
        v.set(sp[0], sp[1], z);
        e.set(k % 2 ? Math.PI / 2 : 0, 0, dir, 'ZYX');
        q.setFromEuler(e);
        M.setMatrixAt(k, m.compose(v, q, one));
      }
      M.instanceMatrix.needsUpdate = true;
    });
  }

  // ------------------------------------------------------------ an old tree's hollow (sized by the world's tree: its own)

  buildHollows() {
    const w = this.world;
    if (!w) return;
    const O = this.pr.p ?? [0, 0, 0];
    const a = this.pr.heading ?? 0, c = Math.cos(a), s = Math.sin(a);
    const toL = (x, y, z) => [c * (x - O[0]) - s * (z - O[2]), y - O[1], s * (x - O[0]) + c * (z - O[2])];
    for (const t of w.trees ?? []) {
      const H = t.hollow;
      if (!H) continue;
      const pl = toL(...H.p);
      // (only the trees in the court: within its walls)
      if (Math.hypot(pl[0], pl[2]) > 20) continue;
      const nl = [c * H.n[0] - s * H.n[2], H.n[1], s * H.n[0] + c * H.n[2]];
      // a dark cavity: a deep bowl turned into the bole, its rim ragged
      const R = mulberry(7);
      const prof = [];
      for (let k = 0; k <= 8; k++) prof.push([Math.sin((k / 8) * Math.PI * 0.5) * 0.5 * (1 + (R() - 0.5) * 0.15), -Math.cos((k / 8) * Math.PI * 0.5) * 0.6]);
      const g = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(Math.max(0.001, r), y)), 14).rotateX(Math.PI / 2);
      g.scale(H.w, H.h, 0.9);
      const m = new THREE.Mesh(g, mat('soot', { color: 0x0d0906, rough: 1, side: THREE.BackSide }));
      const out = new THREE.Vector3(nl[0], 0, nl[2]).normalize();
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), out);
      m.position.set(pl[0] + out.x * 0.19, pl[1], pl[2] + out.z * 0.19);
      this.group.add(m);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.07, 6, 18), material('bark', { scale: 0.6, color: [0.7, 0.62, 0.55], space: 'object' }));
      rim.scale.set(H.w, H.h, 0.6);
      rim.quaternion.copy(m.quaternion);
      rim.position.copy(m.position);
      this.group.add(rim);
    }
  }

  update(dt) {
    this.t += dt;
    if (!this.built) return;
    this.masonry.update(dt);
    this.stepJets(Math.min(dt, 0.05));
    this.stepBridge();
  }

  pick(ray) {
    return this.masonry?.pick?.(ray) ?? null;
  }
}

/** The court's masonry: a village drawing, its water left to the water's renderer. */
class CourtMasonry extends VillageDrawing {
  bind() {
    super.bind();
    const w = this.world;
    // (the pond's voxels are the water's, drawn as water: not tied, not hidden)
    for (const p of this.parts.list) {
      if (!p.cells) continue;
      const keep = [];
      const m0 = [];
      for (let k = 0; k < p.cells.length; k++)
        if (p.mat0[k] !== MAT.water) {
          keep.push(p.cells[k]);
          m0.push(p.mat0[k]);
        } else w.flags[p.cells[k]] &= ~F_HIDDEN;
      p.cells = Int32Array.from(keep);
      p.mat0 = Uint8Array.from(m0);
    }
    w.geomVersion++;
  }
}

const mulberry = mulberry32;

export { bridgeTip };
