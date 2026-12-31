import * as THREE from 'three';
import { resolveGroom, groomBase, groomAt, CREATURE_REGIONS, PATTERNS } from '../sim/groom.js';
import { FUR_VERT_DECL, furVertTan, FUR_FRAG_DECL, FUR_FRAG_COLOUR, FUR_FRAG_LIGHT, furUniforms, FurSpring, CREATURE_WX, furSelfShadow } from './furShade.js';
import { FUR_RULES, kindFlows, flowLean } from '../sim/kindGroom.js';
import { furShellDepth } from './furShadow.js';
import { coatZones, coatField } from '../sim/coatZones.js';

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
 * Its breed's or species' coat is the base (groomBase: each part's length from library/models/dog.json
 * BREEDS' fur, library/models/animal.json SPECIES'), so a groom of nothing draws the coat as before.
 * WP-FURBRUSH (the user's 657): its painted zones over it (sim/coatZones.js: the built-in coat shaved or grown back, zones of
 * its own with their length, density and colours), at each vertex's rest point; none painted: as before.
 */
/**
 * The coat's own trace map close up (FEAT-197: sim/coatTrace.js, render/coatTraceFx.js): each vertex its texel
 * (aCtUv: the map's x, y), read in the vertex stage (the map's texels are cells of the coat, not next to each
 * other: the values, not the uv, are blended across a face): wet (clumping, darker, glossier, the strands hanging),
 * mud (dark and clotted wet, pale and caked dry), sand's grains, a stain in its colour drying darker, snow lying.
 * uCtOn: x on, y the map's N. None (CT_BLANK, uCtOn.x 0): the coat's one value as before.
 */
export const CT_BLANK = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
CT_BLANK.needsUpdate = true;
export const coatUniforms = () => ({ uCt: { value: CT_BLANK }, uCtOn: { value: new THREE.Vector4(0, 1, 0, 0) } });
/** (a shared material's: no map; never changed) */
export const COAT_OFF = Object.freeze(coatUniforms());
export const COAT_VERT_DECL = `attribute vec2 aCtUv;
uniform sampler2D uCt;
uniform vec4 uCtOn;
varying vec4 vCtA;
varying vec4 vCtB;`;
export const COAT_VERTEX = `vCtA = vec4(0.0);
vCtB = vec4(0.0);
if (uCtOn.x > 0.5) {
  vec2 ctQ = (aCtUv + 0.5) / uCtOn.y;
  vCtA = texture2D(uCt, ctQ * 0.5);
  vec4 ctB = texture2D(uCt, vec2(ctQ.x * 0.5 + 0.5, ctQ.y * 0.5));
  // (the stain's colour, darker as it dries; w: the snow lying there)
  vCtB = vec4(pow(ctB.rgb * ctB.rgb, vec3(2.2)) * mix(1.0, 0.5, ctB.w), texture2D(uCt, vec2(ctQ.x * 0.5, ctQ.y * 0.5 + 0.5)).x);
  vCtA.x = max(vCtA.x, 0.7 * vCtA.y); // (mud clots it as wet does)
}`;
export const COAT_FRAG_DECL = `uniform vec4 uCtOn;
varying vec4 vCtA;
varying vec4 vCtB;`;
/** On the coat's colour c (q its strand's cell): the map's stain, mud and sand. */
const COAT_COLOUR = `if (uCtOn.x > 0.5) {
    vec3 ctS = vCtB.rgb;
    c = mix(c, mix(c * ctS * 2.6, ctS, 0.45), clamp(vCtA.w, 0.0, 1.0));
    float ctM = clamp(vCtA.y * 1.4, 0.0, 1.0);
    vec3 ctMc = mix(vec3(0.16, 0.11, 0.07), vec3(0.44, 0.36, 0.26) * (0.8 + 0.3 * gH(q + 5.3)), clamp(1.0 - vCtA.x * 2.0, 0.0, 1.0));
    c = mix(c, ctMc, ctM * (vCtA.x < 0.2 ? 0.65 + 0.35 * step(0.18, gH(q + 2.1)) : 1.0));
    float ctG = step(1.0 - vCtA.z * 0.7, gH(q * 1.7 + 11.0));
    c = mix(c, vec3(0.74, 0.66, 0.5) * (0.8 + 0.4 * gH(q + 4.4)), ctG * 0.85);
  }`;

/**
 * A hide's look from its coat's map (render/beasts.js: the hoofed beasts' shared coat, a near one's own copy of its
 * material while it has a map), after emissivemap_fragment: p its rest-frame point (the sand's grains). The stain in
 * its colour, mud (dark wet, pale and caked dry), sand, wet darker and glossier, snow where it lies.
 */
export const coatLook = (p) => `if (uCtOn.x > 0.5) {
  float ctW = clamp(vCtA.x, 0.0, 1.0);
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb * vCtB.rgb * 2.6, vCtB.rgb, 0.45), clamp(vCtA.w, 0.0, 1.0));
  float ctH = fract(sin(dot(floor(${p} * 400.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.16, 0.11, 0.07), vec3(0.44, 0.36, 0.26) * (0.8 + 0.3 * ctH), clamp(1.0 - ctW * 2.0, 0.0, 1.0)), clamp(vCtA.y * 1.4, 0.0, 1.0));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.66, 0.5), step(1.0 - vCtA.z * 0.7, ctH) * 0.85);
  diffuseColor.rgb *= 1.0 - 0.45 * ctW;
  roughnessFactor = mix(roughnessFactor, 0.3, 0.7 * ctW);
  float ctUp = transformDirectionByInverseViewMatrix(normal, viewMatrix).y;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.92, 0.95), clamp(vCtB.w * 1.3, 0.0, 1.0) * smoothstep(-0.1, 0.4, ctUp));
}`;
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
${COAT_VERT_DECL}
${FUR_VERT_DECL}`;
/**
 * In begin_vertex (uFur the part's fur length; droop: how much the tips hang). The mood's fur up
 * (uFurMood.x, sim/animalLife.js: a dog's hackles along its neck and back, a cat's all over its back
 * and its tail bushed: the trunk's upper side and the tail, standing out and not hanging) and the
 * winter coat (uCoatWx.z: longer all over).
 */
export const groomVertex = (droop = 0.3) => `${groomOffset(droop)}
${furVertTan('normal + aComb.xyz * 1.5 + vec3(0.0, -0.3, 0.0)')}`;
/** The shells' place alone (groomVertex but the strand's tangent: the fur's shadow pass, render/furShadow.js, has no view normal). */
export const groomOffset = (droop = 0.3) => `${COAT_VERTEX}
float gWet = clamp(max(uFurWx.x, vCtA.x), 0.0, 1.0);
float gPart = floor(aFurA.y + 0.5);
float gRaise = clamp(uFurMood.x, 0.0, 3.0) * (gPart < 0.5 ? smoothstep(0.1, 0.7, normal.y) : (abs(gPart - 3.0) < 0.5 ? 1.0 + uFurMood.y : 0.0));
float gFur = uFur * aGroom.x * (1.0 - 0.25 * gWet) * (1.0 + 1.6 * gRaise) * (1.0 + 0.45 * clamp(uCoatWx.z, 0.0, 1.0));
vGroom = aGroom;
vGroom.z = clamp(aGroom.z + 0.6 * gWet, 0.0, 1.0);
vGCol = aGCol;
vMark = aComb.w;
vec3 gDir = normal + aComb.xyz * 1.2 - vec3(0.0, 0.5 * gWet, 0.0);
// (WP-ANIMALHEADS: at the close rung a short coat lies along its comb, its strands streaks, not dots seen end on: fur.json close.lie)
gDir += aComb.xyz * ${CLOSE_LIE.lie.toFixed(3)} * (1.0 - smoothstep(${CLOSE_LIE.near.toFixed(3)}, ${CLOSE_LIE.far.toFixed(3)}, length((modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz))) * (1.0 - smoothstep(${CLOSE_LIE.lieLen[0].toFixed(4)}, ${CLOSE_LIE.lieLen[1].toFixed(4)}, gFur));
transformed += gDir * aShell * gFur;
transformed.y -= aShell * aShell * gFur * (${droop.toFixed(3)} * (1.0 - min(1.0, gRaise)) + 0.5 * gWet);`;
/** WP-ANIMALHEADS: the close rung's lie (fur.json close: lie, lieLen, near, far). */
const CLOSE_LIE = FUR_RULES.close;
/**
 * A merged coat's shells' depth (render/furShadow.js, WP-FUR): placed as groomOffset places them (its groom, mood, weather, the
 * wind), U the coat material's own uniforms (render/dogs.js, render/animals.js furMaterial merged).
 */
export const groomShellDepth = (U, droop, key) =>
  furShellDepth({ key, decl: 'attribute float aShell;\nattribute vec4 aFurA;\n' + GROOM_VERT_DECL, vertex: 'float uFur = aFurA.x;\n' + groomOffset(droop) + '\n' + GROOM_PROJECT, uniforms: U });
/** Before project_vertex: the wind and its motion bend the shells by the square of how far out. */
export const GROOM_PROJECT = 'transformed += uFlow * aShell * aShell * gFur * 1.5;';
export const GROOM_FRAG_DECL = `varying vec4 vGroom;
varying vec4 vGCol;
varying float vMark;
uniform vec3 uMark;
uniform float uMarkKind;
uniform vec3 uCoatWx;
${COAT_FRAG_DECL}
${FUR_FRAG_DECL}
float gH(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float gN(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(gH(i), gH(i + vec3(1, 0, 0)), f.x), mix(gH(i + vec3(0, 1, 0)), gH(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(gH(i + vec3(0, 0, 1)), gH(i + vec3(1, 0, 1)), f.x), mix(gH(i + vec3(0, 1, 1)), gH(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}`;
/**
 * The strand's place (gP) for the cell lookup: circling by the curl, drawn into its lock by the clump. D: the strands' density.
 * The lock's cell and pull: rules fur.json clump (WP-FUR: smaller locks, less pulled: not the patchy coat of before).
 */
const CLUMP = FUR_RULES.clump;
export const groomStrandPoint = (D) => `vec3 gP = vFP;
  gP.xz += vec2(cos(vShell * 9.0), sin(vShell * 9.0)) * vGroom.w * 0.7 / ${D};
  {
    vec3 gc = (floor(gP * ${D} * ${CLUMP.cell.toFixed(3)}) + 0.5) / (${D} * ${CLUMP.cell.toFixed(3)});
    gP = gc + (gP - gc) / max(0.25, 1.0 - vGroom.z * vShell * ${CLUMP.pull.toFixed(3)});
  }`;
/** After the strand's own test: fewer strands where it is thinned (q: its cell). */
export const GROOM_DISCARD = 'if (vShell > 0.01 && gH(q + 9.1) > vGroom.y) discard;';
/** On the coat's colour c: the paint over it, the markings. */
export const GROOM_COLOUR = `c = mix(c, vGCol.rgb, vGCol.a);
  ${COAT_COLOUR}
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
export const GROOM_LIGHT = { colour: `\nfloat furOut = vShell;\nfurWetL = vCtA.x;\nfurSnowL = vCtB.w;\n${FUR_FRAG_COLOUR}`, light: FUR_FRAG_LIGHT + furSelfShadow('vShell') };
/** The merged fur material's own uniforms (its weather, wind and markings: each creature's). */
export const groomUniforms = (mark = [0.08, 0.07, 0.06]) => ({ uFlow: { value: new THREE.Vector3() }, uMark: { value: new THREE.Color(...mark) }, uMarkKind: { value: 0 }, uFurMood: { value: new THREE.Vector2() }, uCoatWx: CREATURE_WX, ...furUniforms([40, 0.1, 0.2, 0.5]), ...coatUniforms() });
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
  // (its texel in its coat's trace map, render/coatTraceFx.js: set while it has one)
  geo.setAttribute('aCtUv', new THREE.BufferAttribute(new Float32Array(nv * 2), 2));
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
  // (the way the coat lies by region, WP-FUR: the rules' flow, a kind's own over it; laid on its brushes' comb by the region's lie)
  const flows = kindFlows(ctx?.flow ?? null), FK = FUR_RULES.hide.lean;
  const withPat = Object.values(G.regions).find((r) => r.pattern && r.pattern !== 'none');
  const Z = coatZones(G.zones);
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
      if (Z) coatField(Z, p, f);
      const b = base[name]?.len ?? 0;
      A[v * 4] = b > 0 ? f.len / b : 1;
      A[v * 4 + 1] = f.dens;
      A[v * 4 + 2] = f.clump;
      A[v * 4 + 3] = f.curl;
      // the comb into the part's own frame (its rotation's transpose)
      const k = R.bone[v] * 9, M = R.rot;
      const fl = flows[name] ? flowLean([R.nrm[v * 3], R.nrm[v * 3 + 1], R.nrm[v * 3 + 2]], flows[name], (reg?.lie ?? 0.6) * FK) : [0, 0, 0];
      const cx = f.comb[0] + fl[0], cy = f.comb[1] + fl[1], cz = f.comb[2] + fl[2];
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
  // (close up its coat's own map draws its wet and snow where they are: render/coatTraceFx.js)
  const W = F.coatTrace ? null : wx ?? F.wx;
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
  // (WP-FURBRUSH: a hoofed beast's or the fox's skinned hide, render/beasts.js: its rest point from its bind positions)
  if (F?.beast) return pickSkin(F.merged?.[0]);
  // (WP-APEFUR: an ape's or a monkey's sculpt, render/apes.js: its skin's rest point, the sculpt's own frame)
  if (F?.ape) return pickSkin(F.mesh);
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
/** (the ray set) A beast's hide or an ape's sculpt picked: its skin's triangle (as posed), the point in its bind frame. */
function pickSkin(m) {
  if (!m?.geometry?.attributes?.position) return null;
  m.updateMatrixWorld(true);
  m.skeleton?.update?.();
  const h = _ray.intersectObject(m, false)[0];
  if (!h?.face) return null;
  const { a, b, c } = h.face;
  const P = m.geometry.attributes.position, N = m.geometry.attributes.normal;
  const [A, B, C] = [a, b, c].map((i) => m.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(m.matrixWorld));
  const bc = THREE.Triangle.getBarycoord(h.point, A, B, C, new THREE.Vector3());
  const at = (X, k) => X.getComponent(a, k) * bc.x + X.getComponent(b, k) * bc.y + X.getComponent(c, k) * bc.z;
  const rest = [0, 1, 2].map((k) => at(P, k));
  const nrm = N ? new THREE.Vector3(...[0, 1, 2].map((k) => at(N, k))).normalize().toArray() : [0, 1, 0];
  return { distance: h.distance, p: rest, n: nrm, world: h.point.toArray(), part: -1, mesh: m };
}
