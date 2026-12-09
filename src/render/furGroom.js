import * as THREE from 'three';
import { resolveGroom, groomBase, groomAt, CREATURE_REGIONS, PATTERNS } from '../sim/groom.js';
import { FUR_VERT_DECL, furVertTan, FUR_FRAG_DECL, FUR_FRAG_COLOUR, FUR_FRAG_LIGHT, furUniforms, FurSpring, CREATURE_WX } from './furShade.js';

/**
 * The dogs' and animals' coats from their groom (sim/groom.js; the sculpting tool's phase 3): their
 * merged fur (render/animals.js mergeCreature: one instanced draw of every shell, each part's fur
 * by vertex) takes, by vertex, the groom where it is in the creature's rest pose:
 *  - aGroom: the length (× the part's own: 1 where the breed's or species' coat is kept), the
 *    density (strands left out), the clump (the strands drawn into locks as they rise), the curl
 *    (the strand's place circling as it rises);
 *  - aComb: the comb's lean (in the part's own frame: the shells slide along it) and the markings'
 *    weight (the pattern brush, a region's pattern: spots, stripes, brindle, a saddle, tipped; their
 *    colour the region's or the coat's darkest);
 *  - aGCol: the paint (its colour and weight over the coat's own).
 * The shading (render/furShade.js): the anisotropic highlight, backlight scatter, the weather (wet:
 * clumped, flattened, darker, glossier; snow white on the back), the wind and its motion sprung.
 * Its breed's or species' coat is the base (groomBase: each part's length from models/dog.js
 * BREEDS' fur, models/animal.js SPECIES'), so a groom of nothing draws the coat as before.
 */
export const GROOM_VERT_DECL = `attribute vec4 aGroom;
attribute vec4 aComb;
attribute vec4 aGCol;
uniform vec3 uFlow;
uniform vec2 uFurWx;
uniform vec2 uFurMood;
uniform vec3 uCoatWx;
varying vec4 vGroom;
varying vec4 vGCol;
varying float vMark;
${FUR_VERT_DECL}`;
/**
 * In begin_vertex (uFur the part's fur length; droop: how much the tips hang). The mood's fur up
 * (uFurMood.x, sim/animalLife.js: a dog's hackles along its neck and back, a cat's all over its back
 * and its tail bushed: the trunk's upper side and the tail, standing out and not hanging) and the
 * winter coat (uCoatWx.z: longer all over).
 */
export const groomVertex = (droop = 0.3) => `float gWet = clamp(uFurWx.x, 0.0, 1.0);
float gPart = floor(aFurA.y + 0.5);
float gRaise = clamp(uFurMood.x, 0.0, 1.0) * (gPart < 0.5 ? smoothstep(0.1, 0.7, normal.y) : (abs(gPart - 3.0) < 0.5 ? 1.0 + uFurMood.y : 0.0));
float gFur = uFur * aGroom.x * (1.0 - 0.25 * gWet) * (1.0 + 1.6 * gRaise) * (1.0 + 0.45 * clamp(uCoatWx.z, 0.0, 1.0));
vGroom = aGroom;
vGroom.z = clamp(aGroom.z + 0.6 * gWet, 0.0, 1.0);
vGCol = aGCol;
vMark = aComb.w;
vec3 gDir = normal + aComb.xyz * 1.2 - vec3(0.0, 0.5 * gWet, 0.0);
transformed += gDir * aShell * gFur;
transformed.y -= aShell * aShell * gFur * (${droop.toFixed(3)} * (1.0 - min(1.0, gRaise)) + 0.5 * gWet);
${furVertTan('normal + aComb.xyz * 1.5 + vec3(0.0, -0.3, 0.0)')}`;
/** Before project_vertex: the wind and its motion bend the shells by the square of how far out. */
export const GROOM_PROJECT = 'transformed += uFlow * aShell * aShell * gFur * 1.5;';
export const GROOM_FRAG_DECL = `varying vec4 vGroom;
varying vec4 vGCol;
varying float vMark;
uniform vec3 uMark;
uniform float uMarkKind;
uniform vec3 uCoatWx;
${FUR_FRAG_DECL}
float gH(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float gN(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(gH(i), gH(i + vec3(1, 0, 0)), f.x), mix(gH(i + vec3(0, 1, 0)), gH(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(gH(i + vec3(0, 0, 1)), gH(i + vec3(1, 0, 1)), f.x), mix(gH(i + vec3(0, 1, 1)), gH(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}`;
/** The strand's place (gP) for the cell lookup: circling by the curl, drawn into its lock by the clump. D: the strands' density. */
export const groomStrandPoint = (D) => `vec3 gP = vFP;
  gP.xz += vec2(cos(vShell * 9.0), sin(vShell * 9.0)) * vGroom.w * 0.7 / ${D};
  {
    vec3 gc = (floor(gP * ${D} * 0.25) + 0.5) / (${D} * 0.25);
    gP = gc + (gP - gc) / max(0.25, 1.0 - vGroom.z * vShell * 0.85);
  }`;
/** After the strand's own test: fewer strands where it is thinned (q: its cell). */
export const GROOM_DISCARD = 'if (vShell > 0.01 && gH(q + 9.1) > vGroom.y) discard;';
/** On the coat's colour c: the paint over it, the markings. */
export const GROOM_COLOUR = `c = mix(c, vGCol.rgb, vGCol.a);
  c = mix(c, vec3(dot(c, vec3(0.3, 0.59, 0.11))) * 0.92, 0.3 * clamp(uCoatWx.z, 0.0, 1.0)); // (the winter coat: duller)
  if (vMark > 0.01) {
    float mk = 0.0;
    if (uMarkKind < 0.5) mk = smoothstep(0.58, 0.66, gN(vFP * 16.0));
    else if (uMarkKind < 1.5) mk = smoothstep(0.35, 0.6, sin(vFP.z * 42.0 + 3.0 * gN(vFP * 5.0)));
    else if (uMarkKind < 2.5) mk = smoothstep(0.55, 0.8, sin(vFP.z * 70.0 + 5.0 * gN(vFP * 9.0))) * (0.6 + 0.4 * gN(vFP * 30.0));
    else if (uMarkKind < 3.5) mk = smoothstep(0.1, 0.5, normalize(vFN).y);
    else mk = smoothstep(0.55, 0.9, vShell);
    c = mix(c, uMark, clamp(vMark * mk, 0.0, 1.0));
  }`;
export const GROOM_LIGHT = { colour: `\nfloat furOut = vShell;\n${FUR_FRAG_COLOUR}`, light: FUR_FRAG_LIGHT };
/** The merged fur material's own uniforms (its weather, wind and markings: each creature's). */
export const groomUniforms = (mark = [0.08, 0.07, 0.06]) => ({ uFlow: { value: new THREE.Vector3() }, uMark: { value: new THREE.Color(...mark) }, uMarkKind: { value: 0 }, uFurMood: { value: new THREE.Vector2() }, uCoatWx: CREATURE_WX, ...furUniforms([40, 0.1, 0.2, 0.5]) });
/** A creature's fur up by its mood (0..1; bush: the tail's more, a cat's): each merged fur of F (render/dogs.js, render/animals.js). */
export function setFurMood(F, raise = 0, bush = 0) {
  for (const m of F.shells ?? []) {
    const U = m.material?.userData?.furU;
    if (U?.uFurMood) U.uFurMood.value.set(raise, bush);
  }
}

/** The attributes a merged fur's geometry gets (render/animals.js mergeCreature), neutral: the coat as built. */
export function groomAttributes(geo, nv) {
  const A = new Float32Array(nv * 4);
  for (let i = 0; i < nv; i++) A.set([1, 1, 0, 0], i * 4);
  geo.setAttribute('aGroom', new THREE.BufferAttribute(A, 4));
  geo.setAttribute('aComb', new THREE.BufferAttribute(new Int8Array(nv * 4), 4, true));
  geo.setAttribute('aGCol', new THREE.BufferAttribute(new Uint8Array(nv * 4), 4, true));
}

const lin = (c) => c.map((x) => Math.pow(x, 2.2));
const MARK_KIND = { spots: 0, stripes: 1, brindle: 2, saddle: 3, tipped: 4 };
/**
 * A creature figure's coat from its groom: kind 'dog' or 'animal', ctx { breed, size } or
 * { species, coat }, stored (its groom, null: the base), models { BREEDS } or { SPECIES }. Sets the
 * attributes of each merged fur mesh (F.shells with geometry.userData.groomRest), the markings'
 * colour and kind; F.groom the resolved groom. Returns the vertices groomed.
 */
export function applyCreatureGroom(F, kind, ctx, stored, models, doc = null) {
  const G = resolveGroom(kind, ctx, stored, models, doc);
  const base = groomBase(kind, ctx, models);
  F.groom = G;
  F.groomCtx = { kind, ctx, models };
  let n = 0;
  const f = {}, p = [0, 0, 0];
  // the markings: the first region with a pattern of its own sets the kind and colour (else spots, the coat's darkest)
  const withPat = Object.values(G.regions).find((r) => r.pattern && r.pattern !== 'none');
  const patCol = Object.values(G.regions).find((r) => r.patCol)?.patCol;
  for (const m of F.shells ?? []) {
    const R = m.geometry?.userData?.groomRest;
    if (!R) continue;
    const g = m.geometry, A = g.attributes.aGroom.array, C = g.attributes.aComb.array, P = g.attributes.aGCol.array;
    const nv = R.part.length;
    for (let v = 0; v < nv; v++) {
      const name = CREATURE_REGIONS[R.part[v]] ?? 'trunk';
      const reg = G.regions[name];
      p[0] = R.rest[v * 3];
      p[1] = R.rest[v * 3 + 1];
      p[2] = R.rest[v * 3 + 2];
      groomAt(G, reg, p, f);
      const b = base[name]?.len ?? 0;
      A[v * 4] = b > 0 ? f.len / b : 1;
      A[v * 4 + 1] = f.dens;
      A[v * 4 + 2] = f.clump;
      A[v * 4 + 3] = f.curl;
      // the comb into the part's own frame (its rotation's transpose)
      const k = R.bone[v] * 9, M = R.rot;
      const cx = f.comb[0], cy = f.comb[1], cz = f.comb[2];
      C[v * 4] = Math.round(127 * Math.max(-1, Math.min(1, M[k] * cx + M[k + 1] * cy + M[k + 2] * cz)));
      C[v * 4 + 1] = Math.round(127 * Math.max(-1, Math.min(1, M[k + 3] * cx + M[k + 4] * cy + M[k + 5] * cz)));
      C[v * 4 + 2] = Math.round(127 * Math.max(-1, Math.min(1, M[k + 6] * cx + M[k + 7] * cy + M[k + 8] * cz)));
      C[v * 4 + 3] = Math.round(127 * f.pat);
      const w = reg?.root ? 1 : f.paint;
      if (w > 0 && f.root) {
        const c = lin(f.root);
        P.set([c[0] * 255, c[1] * 255, c[2] * 255, w * 255].map((x) => Math.round(Math.max(0, Math.min(255, x)))), v * 4);
      } else P.fill(0, v * 4, v * 4 + 4);
      n++;
    }
    for (const k of ['aGroom', 'aComb', 'aGCol']) g.attributes[k].needsUpdate = true;
    const U = m.material?.userData?.furU;
    if (U) {
      U.uMarkKind.value = MARK_KIND[withPat?.pattern] ?? 0;
      if (patCol) U.uMark.value.setRGB(...lin(patCol.match(/[0-9a-f]{2}/gi).map((h) => parseInt(h, 16) / 255)));
    }
  }
  return n;
}
void PATTERNS;

/**
 * Each frame: the wind and the creature's motion through its fur (sprung, in its own frame), and
 * the weather on it ({ wet, snow } 0..1: phase 5's; none: dry).
 */
const _p = new THREE.Vector3(), _q = new THREE.Quaternion();
export function updateCreatureFur(F, dt, wx = null) {
  if (!F.shells?.length) return;
  F.furSpring ??= new FurSpring(22, 6);
  if (dt > 0 && F.root) {
    F.root.getWorldPosition(_p);
    F.root.getWorldQuaternion(_q).invert();
    // (the wind where it stands, when the weather gives it its own: render/bodyWeatherFx.js windLocal)
    F.furSpring.update(_p, dt, _q, F.windLocal ?? null);
  }
  const W = wx ?? F.wx;
  for (const m of F.shells) {
    const U = m.material?.userData?.furU;
    if (!U) continue;
    U.uFlow.value.copy(F.furSpring.o);
    U.uFurWx.value.set(W?.wet ?? 0, W?.snow ?? 0);
  }
}
/** The weather on a creature's fur, set by phase 5 (kept until changed). */
export function creatureWeather(F, wet = 0, snow = 0) {
  F.wx = { wet, snow };
  updateCreatureFur(F, 0);
  return F.wx;
}

/**
 * Where a ray meets a creature's merged fur in its rest pose (the Rig's Groom tab on a stand-in):
 * the point and normal in its rest frame, its part. ray: { origin, direction } (world).
 */
const _ray = new THREE.Raycaster();
export function pickCreature(F, origin, direction) {
  _ray.set(new THREE.Vector3(...origin), new THREE.Vector3(...direction).normalize());
  let best = null;
  for (const m of F.shells ?? []) {
    const R = m.geometry?.userData?.groomRest;
    if (!R) continue;
    const h = _ray.intersectObject(m, false)[0];
    if (!h || (best && best.distance < h.distance)) continue;
    const { a, b, c } = h.face;
    // (its corners as drawn, skinned, in the world: the barycentric weights of the point)
    const [A, B, C] = [a, b, c].map((i) => m.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(m.matrixWorld));
    const bc = THREE.Triangle.getBarycoord(h.point, A, B, C, new THREE.Vector3());
    const rest = [0, 1, 2].map((k) => R.rest[a * 3 + k] * bc.x + R.rest[b * 3 + k] * bc.y + R.rest[c * 3 + k] * bc.z);
    const nrm = new THREE.Vector3(...[0, 1, 2].map((k) => R.nrm[a * 3 + k] * bc.x + R.nrm[b * 3 + k] * bc.y + R.nrm[c * 3 + k] * bc.z)).normalize();
    best = { distance: h.distance, p: rest, n: nrm.toArray(), world: h.point.toArray(), part: R.part[a], mesh: m };
  }
  return best;
}
