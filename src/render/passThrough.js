import * as THREE from 'three';
import { matUnique } from './materials.js';
import { patchShader } from './shaderPatch.js';
import { F_HIDDEN } from '../sim/world.js';
import { QUALITY_PRESETS } from './quality.js';
import { FLAME_GAIN } from './flameLook.js';
import { alwaysDrawn } from './culling.js';

/**
 * A wall made fluid (sim/passThrough.js; PLAN3 ER) drawn as a slab of its own stuff gone liquid:
 * its voxels hidden from the voxel and surface meshes while it lasts (F_HIDDEN, as a door's leaf is
 * drawn instead of its voxels), a box in the area's frame in their place, its two faces a grid that
 * the ripples move, its material the material library's (render/materials.js: brick, stone, wood,
 * concrete…, its texture showing through) patched ('passFluid', render/shaderPatch.js):
 *  - glassy: its roughness down to a wet sheen as it turns fluid (the sky's light in it), a little
 *    see-through (a man in it a shadow inside), a slow sheen flowing over it;
 *  - the faces moved by a soft ripple and by the sim's rings (area.ripples: a crown at the entry, then
 *    rings running out and dying) and dents (area.dents: the face pushed in round a body crossing it,
 *    its rim raised: the Mexican hat of sim/waterBody.js pressCavity), their normals by the slope;
 *  - its edge flowing (the spell areas' fluid edge, render/spellAreas.js: noise carried along it,
 *    a faint band of the spell's colour);
 *  - as it sets (area.k → 0) the ripples still and the sheen goes; set, the voxels are shown again.
 * Its program (the library's textured one with this patch: one for every kind) compiled when a world comes
 * (precompile: render/view.js compileAhead), and its voxels hidden only once it is ready (ready: the
 * engine compiles in the background, render/asyncCompile.js, and draws nothing transparent meanwhile:
 * the doorway stood open a few seconds on the laptop).
 * By the tier (render/quality.js TIER_SECTIONS.passFluid): seg (grid cells a metre), rings and dents
 * uploaded, the sheen. Costs (this.stats): the slabs drawn, their vertices, ms a frame.
 */
const NR = 10, ND = 4;
const KIND = { brick: 'brick', stone: 'stone', ashlar: 'stone', basalt: 'rock', granite: 'rock', limestone: 'stone', marble: 'stone', rock: 'rock', concrete: 'concrete', plaster: 'plaster', clay: 'terracotta', soil: 'rock', earth: 'rock', sand: 'rock', ice: 'glass' };
const kindOf = (name = '') => KIND[name] ?? (/wood|oak|pine|plank|timber|log|bark|willow/.test(name) ? 'wood' : /brick/.test(name) ? 'brick' : /concrete|cement/.test(name) ? 'concrete' : 'stone');
export const passTier = (name) => QUALITY_PRESETS[name]?.passFluid ?? QUALITY_PRESETS.medium.passFluid;

const VERT_HEAD = /* glsl */ `
uniform float uPK, uPT;
uniform vec4 uPBox; // sHalf, tMin, tMax, thick
uniform vec4 uRip[${NR}]; // x, y, age, amp
uniform float uRipF[${NR}]; // its face (+1 front, -1 back)
uniform vec4 uDent[${ND}]; // x, y, amp, face
uniform vec2 uDentR[${ND}]; // its radii (across, up)
attribute float aFace;
varying vec3 vPQ; // the local place (x, y) and its face
float pfEdge(vec2 q) { return min(uPBox.x - abs(q.x), min(q.y - uPBox.y, uPBox.z - q.y)); }
float pfH(vec2 q, float face) {
  float h = 0.009 * sin(q.x * 7.0 + uPT * 1.7) * sin(q.y * 5.0 - uPT * 1.3) + 0.005 * sin((q.x + q.y) * 11.0 + uPT * 2.3);
  for (int i = 0; i < ${NR}; i++) {
    if (uRip[i].w <= 0.0 || uRipF[i] != face) continue;
    float age = uRip[i].z;
    float r = length(q - uRip[i].xy);
    // the crown where it went in (a quick bulge), then the rings running out and dying
    float x = r - (0.12 + age * 0.85);
    h += uRip[i].w * (0.05 * exp(-r * r / 0.03) * exp(-age * 5.0) + 0.03 * exp(-x * x / 0.015) * cos(x * 26.0) * exp(-age * 1.3));
  }
  for (int i = 0; i < ${ND}; i++) {
    if (uDent[i].z <= 0.0 || uDent[i].w != face) continue;
    vec2 d = (q - uDent[i].xy) / uDentR[i];
    float r2 = dot(d, d);
    // the face pushed in round the body, its rim raised (the water it pushed aside)
    h -= uDent[i].z * (1.0 - 0.55 * r2) * exp(-0.75 * r2);
  }
  return h * uPK * smoothstep(0.0, 0.12, pfEdge(q));
}
`;

function patchFluid(shader) {
  const U = this.userData.passU;
  Object.assign(shader.uniforms, U);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${VERT_HEAD}`)
    .replace(
      '#include <beginnormal_vertex>',
      `#include <beginnormal_vertex>
      if (aFace != 0.0) {
        float e = 0.03;
        float hx = (pfH(position.xy + vec2(e, 0.0), aFace) - pfH(position.xy - vec2(e, 0.0), aFace)) / (2.0 * e);
        float hy = (pfH(position.xy + vec2(0.0, e), aFace) - pfH(position.xy - vec2(0.0, e), aFace)) / (2.0 * e);
        objectNormal = aFace * normalize(vec3(-hx, -hy, 1.0));
      }`
    )
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vPQ = vec3(position.xy, aFace);\n  if (aFace != 0.0) transformed.z += aFace * pfH(position.xy, aFace);');
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
      uniform float uPK, uPT, uPSheen;
      uniform vec4 uPBox;
      uniform vec3 uPTint;
      varying vec3 vPQ;
      float pfHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float pfNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(pfHash(i), pfHash(i + vec2(1, 0)), f.x), mix(pfHash(i + vec2(0, 1)), pfHash(i + vec2(1, 1)), f.x), f.y); }`
    )
    .replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      // (a little see-through while fluid: a body in it a shadow inside)
      diffuseColor.a *= mix(1.0, 0.8, uPK);`
    )
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, 0.07, uPK);')
    .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n  metalnessFactor *= 1.0 - uPK;')
    .replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      {
        vec2 q = vPQ.xy;
        float t = uPT * 0.3;
        // the edge flowing (as the spell areas' rim): noise carried along it, a faint band of the spell's colour
        float e = min(uPBox.x - abs(q.x), min(q.y - uPBox.y, uPBox.z - q.y));
        float n = pfNoise(q * 3.5 + vec2(t, -t * 0.8)) * 0.6 + pfNoise(q * 9.0 - vec2(t * 1.3, t)) * 0.4;
        // (x * x, not pow(x, 2.0): pow of a negative base is undefined in GLSL, NaN on the GPU: the slab was drawn as nothing)
        float be = e - 0.05 - 0.05 * n;
        float band = exp(-be * be / 0.0012) * step(0.5, abs(vPQ.z));
        // a slow sheen running over the face
        float sh = pow(pfNoise(q * 2.2 + vec2(t * 0.7, t * 1.1)), 3.0) * uPSheen;
        totalEmissiveRadiance += uPTint * (band * 0.45 + sh * 0.22) * uPK;
      }`
    );
}

/** The slab's geometry in the area's frame: x across (−sHalf..sHalf), y up its face (tMin..tMax), z out of its front (0) to its back (−thick). */
function slabGeometry(A, seg) {
  const sx = A.sHalf, t0 = A.tMin, t1 = A.tMax, T = A.thick;
  const nx = Math.max(2, Math.ceil(2 * sx * seg)), ny = Math.max(2, Math.ceil((t1 - t0) * seg));
  const pos = [], nor = [], uv = [], face = [], idx = [];
  const grid = (z, f) => {
    const b = pos.length / 3;
    for (let j = 0; j <= ny; j++)
      for (let i = 0; i <= nx; i++) {
        const x = -sx + (2 * sx * i) / nx, y = t0 + ((t1 - t0) * j) / ny;
        pos.push(x, y, z);
        nor.push(0, 0, f);
        uv.push(x, y);
        face.push(f);
      }
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const a = b + j * (nx + 1) + i, c = a + nx + 1;
        if (f > 0) idx.push(a, a + 1, c, a + 1, c + 1, c);
        else idx.push(a, c, a + 1, a + 1, c, c + 1);
      }
  };
  grid(0, 1);
  grid(-T, -1);
  // the four sides (static: they meet the wall's own voxels)
  const quad = (p0, p1, p2, p3, n) => {
    const b = pos.length / 3;
    for (const p of [p0, p1, p2, p3]) pos.push(...p), nor.push(...n), uv.push(p[0] + p[2], p[1]), face.push(0);
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  quad([-sx, t0, 0], [-sx, t0, -T], [-sx, t1, -T], [-sx, t1, 0], [-1, 0, 0]);
  quad([sx, t0, -T], [sx, t0, 0], [sx, t1, 0], [sx, t1, -T], [1, 0, 0]);
  quad([-sx, t1, 0], [-sx, t1, -T], [sx, t1, -T], [sx, t1, 0], [0, 1, 0]);
  quad([-sx, t0, -T], [-sx, t0, 0], [sx, t0, 0], [sx, t0, -T], [0, -1, 0]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aFace', new THREE.Float32BufferAttribute(face, 1));
  g.setIndex(idx);
  g.computeBoundingSphere();
  // (the ripples move it a few cm: room for them)
  g.boundingSphere.radius += 0.2;
  return g;
}

export class PassThroughRenderer {
  constructor(parent) {
    this.root = new THREE.Group();
    this.root.name = 'passThrough';
    parent.add(this.root);
    this.items = new Map();
    this.world = null;
    this.t = 0;
    this.tier = passTier('medium');
    this.stats = { drawn: 0, verts: 0, ms: 0, builds: 0 };
    // (render/view.js: compile a mesh ahead; is a material's program ready)
    this.precompile = null;
    this.ready = null;
    this.warm = null;
  }

  setTier(name) {
    this.tier = passTier(name);
  }

  setWorld(w) {
    for (const id of [...this.items.keys()]) this.drop(id);
    this.world = w;
  }

  /**
   * The slab's program compiled ahead, once: a stand-in area; its material kept, so the program is.
   * At the world's first frame (render/view.js precompileWorld), not in setWorld: the scene's fog is
   * set after it (view.applyWeather), and a program compiled before had none, ~7 s of a cold load's
   * compiles on D3D for a program never drawn (PLAN3 GC).
   */
  warmUp() {
    const w = this.world;
    if (!this.warm && this.precompile && w?.mat) {
      const A = { id: 0, matName: 'stone', sHalf: 0.5, tMin: 0, tMax: 1, thick: 0.25, n: [0, 0, 1], v: [0, 1, 0], c: [0, -50, 0], cells: [] };
      const g = slabGeometry(A, 2);
      const m = this.material(A);
      this.warm = new THREE.Mesh(g, m);
      alwaysDrawn(this.warm, "a stand-in for compiling the slab's program ahead: never in the scene");
      try {
        this.precompile(this.warm);
      } catch {
        /* compiled when first drawn, then */
      }
    }
  }

  /** Its voxels hidden (drawn by the slab instead) or shown again. */
  hide(A, on) {
    const w = this.world;
    if (!w?.flags) return;
    let n = 0;
    for (const i of A.cells)
      if (w.mat[i]) {
        const was = w.flags[i] & F_HIDDEN;
        if (on && !was) (w.flags[i] |= F_HIDDEN), n++;
        else if (!on && was) (w.flags[i] &= ~F_HIDDEN), n++;
      }
    if (n) w.geomVersion = (w.geomVersion ?? 0) + 1;
  }

  /** The slab's material: the library's for the stuff, transparent, its patch and uniforms. */
  material(A) {
    const m = matUnique(kindOf(A.matName));
    m.transparent = true;
    m.depthWrite = true;
    m.userData.passU = {
      uPK: { value: 0 },
      uPT: { value: 0 },
      uPSheen: { value: 1 },
      uPBox: { value: new THREE.Vector4(A.sHalf, A.tMin, A.tMax, A.thick) },
      uPTint: { value: new THREE.Color(0x9fdcff) },
      uRip: { value: Array.from({ length: NR }, () => new THREE.Vector4()) },
      uRipF: { value: new Array(NR).fill(0) },
      uDent: { value: Array.from({ length: ND }, () => new THREE.Vector4()) },
      uDentR: { value: Array.from({ length: ND }, () => new THREE.Vector2(0.3, 0.8)) },
    };
    patchShader(m, 'passFluid', patchFluid);
    return m;
  }

  build(A) {
    const m = this.material(A);
    const g = slabGeometry(A, this.tier.seg);
    const mesh = new THREE.Mesh(g, m);
    // the area's frame: x = v × n (−u), y = v, z = n (right-handed), at its face's middle bottom
    const n = new THREE.Vector3(...A.n), v = new THREE.Vector3(...A.v);
    const x = new THREE.Vector3().crossVectors(v, n);
    mesh.matrixAutoUpdate = false;
    mesh.matrix.makeBasis(x, v, n).setPosition(A.c[0], A.c[1], A.c[2]);
    mesh.matrixWorldNeedsUpdate = true;
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.renderOrder = 3;
    mesh.name = `passFluid:${A.id}`;
    this.root.add(mesh);
    this.stats.builds++;
    return { A, mesh, mat: m, verts: g.attributes.position.count, hidden: false };
  }

  drop(id) {
    const it = this.items.get(id);
    if (!it) return;
    if (it.hidden) this.hide(it.A, false);
    this.root.remove(it.mesh);
    it.mesh.geometry.dispose();
    it.mat.dispose();
    this.items.delete(id);
  }

  update(dt) {
    const t0 = performance.now();
    this.t += dt;
    const w = this.world;
    const live = new Set();
    let verts = 0;
    if (w?.passAreas?.length) {
      const now = w.time ?? 0;
      const T = this.tier;
      for (const A of w.passAreas) {
        if (A.state === 'gone') continue;
        live.add(A.id);
        let it = this.items.get(A.id);
        if (!it) this.items.set(A.id, (it = this.build(A)));
        // (its voxels hidden once its program is ready: till then they stand where it is)
        if (!it.hidden && (this.ready?.(it.mat) ?? true)) (this.hide(A, true), (it.hidden = true));
        const U = it.mat.userData.passU;
        U.uPK.value = A.k ?? 0;
        U.uPT.value = this.t;
        U.uPSheen.value = T.sheen;
        U.uPTint.value.setHex(0x9fdcff).multiplyScalar(FLAME_GAIN.k ?? 1);
        // (in the slab's frame x is −s: x = v × n = −u)
        const R = A.ripples ?? [];
        for (let k = 0; k < NR; k++) {
          const r = k < T.rings ? R[R.length - 1 - k] : null;
          if (r) U.uRip.value[k].set(-r.s, r.t, now - r.t0, r.a), (U.uRipF.value[k] = r.face);
          else U.uRip.value[k].set(0, 0, 0, 0), (U.uRipF.value[k] = 0);
        }
        const D = A.dents ?? [];
        for (let k = 0; k < ND; k++) {
          const d = k < T.dents ? D[k] : null;
          if (d) U.uDent.value[k].set(-d.s, d.t, d.amp, d.face), U.uDentR.value[k].set(d.rs, d.rt);
          else U.uDent.value[k].set(0, 0, 0, 0);
        }
        verts += it.verts;
      }
    }
    for (const id of [...this.items.keys()]) if (!live.has(id)) this.drop(id);
    this.stats.drawn = live.size;
    this.stats.verts = verts;
    this.stats.ms = performance.now() - t0;
  }

  dispose() {
    for (const id of [...this.items.keys()]) this.drop(id);
    if (this.warm) this.warm.geometry.dispose(), this.warm.material.dispose(), (this.warm = null);
    this.root.parent?.remove(this.root);
  }
}
