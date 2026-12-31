import * as THREE from 'three';
import { matUnique } from './materials.js';
import { patchShader } from './shaderPatch.js';
import { coatCardDepth, cardShadow } from './cardShadows.js';
import { furCardLayout, leanDir, regionOfBone, regionOfPart, vertexRegion, pickCoatCards, coatTier, COAT_RULES, seeded, hexLinear } from '../sim/coatCards.js';
import { resolveGroom } from '../sim/groom.js';
import { kindFlows, beastGroom } from '../sim/kindGroom.js';
import { coatZones, coatAt } from '../sim/coatZones.js';
import { HAIR_MASK } from '../sim/hairMask.js';
import { normalizeGroom } from '../sim/groom.js';
import { builtinGroomPresets, groomPresetOf, loadSpeciesPresets } from '../sim/groomPresets.js';
import { FUR_FACE, FUR_CLOSE_GLSL, FC_U, furCloseMaterial } from './furClose.js';
import FUR_RULES from '../files/rules/fur.json' with { type: 'json' };
import { COAT_PATTERN_GLSL } from './furShade.js';

/**
 * The furred creatures' guard-hair cards close up (AAA roadmap A14, FEAT-334; sim/coatCards.js the layout and the
 * rungs): over a creature's skinned body, by its coat's groom (its species' coat in its creature's 📦 library entry,
 * FEAT-275), each card a tuft of strands standing from a vertex of the body and leaning back along it by its region's
 * lie, skinned to that vertex's bones (so it moves with the body, no work a frame); one draw a creature, its count by
 * the rung (drawRange: the cards in a random order, the first n of them spread over the whole coat).
 *
 *   coatCardGeometry(src, regionOf, regions, n, opts)   the cards over a skinned geometry's vertices (see below)
 *   coatCardMaterial(pattern)                           the cards' material (render/materials.js 'organic', patched
 *                                                       'coatCards:card'; pattern 1 a Holstein's patches, 2 a dapple
 *                                                       grey's: as render/beasts.js paints the hide under them;
 *                                                       11..13 a cat's tabby, tiger or leopard pattern, the shells'
 *                                                       own function: WP-ONELOOK, catPatternOf)
 *   attachCoatCards(F, geo, skeleton, material)         a creature's card mesh (hidden till it is near)
 *   setCoatCards(F, n)                                  n of its cards drawn (0: none, hidden)
 *   buildMergedCards(F, regions) / buildBeastCards(F, regions, o) / buildSculptCards(F, T, M, bones, regions)
 *                                                       a merged creature's (dogs, cats), a hoofed one's, an ape's
 *   new CoatCardRung(share)                             a renderer's rung: setTier(name), apply(entries, build)
 *   coatsRead()                                         the creatures' coats read from their entries (cards wait for them)
 *   creatureRegions(kind, ctx, stored, models)          a creature's groom regions (its own, its species' kept preset,
 *                                                       its entry's coat, else the base's)
 *
 * The material is the library's (one a pattern, shared): WP-WGPU1's TSL port names it 'coatCards:card'.
 *
 * **The fringe** (WP-FURCLOSE2, round 360; the lead's shot of the lab's dog: the shells' outline stair-stepped, no soft fringe
 * of hairs against the background; rules fur.json fringe): fins, a strip of strands standing out of each edge of the furred
 * surface, drawn with the cards' material (a fin's aCu.z over 1.5): seen only where the surface turns away from the eye
 * (1 − |n·v| over fringe.sil) and within fringe.near, gone by fringe.far (their mesh hidden past it: nothing drawn further).
 * The cards' and fins' strands soft (their coverage by the pixel's size: alpha to coverage where the target has samples,
 * else the shells' dither, render/furClose.js), darker at the root (fringe.ao), lit along the strand (fringe.kk: two lobes
 * along its tangent, the cards' v's direction on the screen).
 *
 * **Combed** (WP-FURCLOSE3, round 362; the lead's shot after it: the fringe stood straight out like static, pale, stiff and
 * long, a halo of bristles): a fin's strands lie along the surface the coat's way (its flow laid on the surface, rising off
 * it by fringe.lift only), fringe.len shorter, fringe.width thinner, their last fringe.tip fading (soft tips), in the coat's
 * colour there (the shells' under them), darker at the root; shaded with their normal turned towards the eye (fringe.face:
 * a fin is seen edge on at the outline, where the grazing sheen made it white) and their highlight × fringe.shine.
 *
 *   coatFinGeometry(src, o)                             the fins over a geometry's edges (see below)
 *   attachCoatFins(F, geo, o) / setCoatFins(F, on)     a creature's fin mesh (hidden till it is close) / shown or hidden
 *   buildPartFins(F) / recolourPartFins(F)              a parted creature's (human.html's dog: render/dogs.js buildDog, not
 *                                                       merged), each furred part's own rigid fins; their colours again
 */

/** Its rest frame's way back along the body (a coat lies to the tail, a little down). */
const BACK = COAT_RULES.card.back;
/** The most cards a creature is built with (the highest tier's; a lower tier draws fewer of them). */
export const MAX_COAT_CARDS = Math.max(...Object.values(COAT_RULES.tiers).map((T) => T.cards));

const _a = new THREE.Vector3(), _n = new THREE.Vector3(), _d = new THREE.Vector3(), _x = new THREE.Vector3();

/**
 * The cards over a skinned geometry: src { position, normal, skinIndex, skinWeight, color? } (its attributes: the bind
 * pose's), regionOf(i) the region a vertex's card takes (null: none there), regions the groom's, n cards. opts:
 *  - restNormal(i, out) / toLocal(i, v): for a geometry whose vertices are each in a part's own frame (render/animals.js
 *    mergeCreature), the vertex's normal in the creature's rest frame and a way from it into the part's (default: the
 *    geometry's own, the identity);
 *  - vertexColour: the card's colour the body's own there (src.color: a hide's coat laid on by place, an ape's sculpt),
 *    the groom's tip a shade over it; else the groom's root and tip;
 *  - flows: the way the coat lies by region (sim/kindGroom.js kindFlows: a kind's groomFlow over the rules'; WP-FUR: a
 *    leg's cards down the leg, not standing back off it as shaggy columns); default the rules';
 *  - seed;
 *  - zones, rest(i) (WP-FURBRUSH, the user's 657: the groom's painted zones, sim/coatZones.js coatZones, and a vertex's rest point):
 *    no card where the coat is shaved (its grow under hairMask.json creature.cardGrow);
 *  - patternOf(i) (WP-ONELOOK, FEAT-469): a cat's coat pattern's inputs at a vertex, [part + 10 × axis, normal's y, scale,
 *    offset along] (catPatternOf): aCq on each of its card's vertices, read by the material's cats' patterns (uPattern 11..13).
 * → a BufferGeometry: position, normal, skinIndex, skinWeight, color, aCu (across, along, the card's seed), aCq where
 * patternOf is given; 4 vertices and 2 triangles a card; userData.cards.
 */
export function coatCardGeometry(src, regionOf, regions, n, opts = {}) {
  const P = src.position, N = src.normal, SI = src.skinIndex, SW = src.skinWeight, C = opts.vertexColour ? src.color : null;
  const nv = P.count;
  const samples = new Array(nv);
  const Z = opts.zones && opts.rest ? opts.zones : null, at = {}, least = HAIR_MASK.creature.cardGrow;
  for (let i = 0; i < nv; i++) samples[i] = Z && coatAt(Z, opts.rest(i), at).g < least && !at.z ? null : regionOf(i);
  const cards = furCardLayout(samples, regions, n, { seed: opts.seed ?? 1 });
  const m = cards.length;
  const pos = new Float32Array(m * 12), nrm = new Float32Array(m * 12), col = new Float32Array(m * 12), cu = new Float32Array(m * 12);
  const cq = opts.patternOf ? new Float32Array(m * 16) : null;
  const si = new Uint16Array(m * 16), sw = new Float32Array(m * 16);
  const idx = new Uint32Array(m * 6);
  const { taper, rise } = COAT_RULES.card;
  const rn = [0, 0, 0];
  const flows = opts.flows ?? kindFlows(null);
  cards.forEach((c, k) => {
    const i = c.i;
    _a.fromBufferAttribute(P, i);
    _n.fromBufferAttribute(N, i).normalize();
    // (the strand's way in the rest frame, then in the vertex's own)
    if (opts.restNormal) opts.restNormal(i, rn);
    else (rn[0] = _n.x), (rn[1] = _n.y), (rn[2] = _n.z);
    const w = leanDir(rn, flows[c.region] ?? BACK, c.lie);
    _d.set(w[0], w[1], w[2]);
    if (opts.toLocal) opts.toLocal(i, _d);
    _x.crossVectors(_n, _d);
    if (_x.lengthSq() < 1e-8) _x.set(1, 0, 0).cross(_n);
    _x.normalize();
    const root = _a.addScaledVector(_n, -rise * c.len);
    const hw = c.wid / 2, tw = hw * taper;
    const v = [
      [root.x - _x.x * hw, root.y - _x.y * hw, root.z - _x.z * hw, 0, 0],
      [root.x + _x.x * hw, root.y + _x.y * hw, root.z + _x.z * hw, 1, 0],
      [root.x + _d.x * c.len - _x.x * tw, root.y + _d.y * c.len - _x.y * tw, root.z + _d.z * c.len - _x.z * tw, 0, 1],
      [root.x + _d.x * c.len + _x.x * tw, root.y + _d.y * c.len + _x.y * tw, root.z + _d.z * c.len + _x.z * tw, 1, 1],
    ];
    let r0 = c.root, r1 = c.tip;
    if (C) {
      const own = [C.getX(i), C.getY(i), C.getZ(i)];
      // (the body's colour, its tip a shade by the groom's own root to tip)
      const lum = (q) => 0.3 * q[0] + 0.59 * q[1] + 0.11 * q[2] + 1e-4;
      const k2 = Math.max(0.55, Math.min(1.25, lum(c.tip) / lum(c.root)));
      r0 = own.map((x) => x * 0.9);
      r1 = own.map((x) => x * (0.75 + 0.25 * k2));
    }
    v.forEach((q, j) => {
      const o = k * 4 + j;
      pos.set(q.slice(0, 3), o * 3);
      nrm.set([_n.x, _n.y, _n.z], o * 3);
      col.set(j < 2 ? r0 : r1, o * 3);
      cu.set([q[3], q[4], c.seed], o * 3);
      if (cq) cq.set(opts.patternOf(i), o * 4);
      for (let s = 0; s < 4; s++) (si[o * 4 + s] = SI.getComponent(i, s)), (sw[o * 4 + s] = SW.getComponent(i, s));
    });
    idx.set([k * 4, k * 4 + 2, k * 4 + 1, k * 4 + 1, k * 4 + 2, k * 4 + 3], k * 6);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aCu', new THREE.BufferAttribute(cu, 3));
  if (cq) g.setAttribute('aCq', new THREE.BufferAttribute(cq, 4));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.userData.cards = m;
  g.userData.regions = cards.reduce((o, c) => ((o[c.region] = (o[c.region] ?? 0) + 1), o), {});
  return g;
}

/**
 * A skinned body's vertex regions by the bone that carries it most (sim/coatCards.js regionOfBone), the belly pale and
 * the neck's top a mane (vertexRegion); bare (null) where bare(i) says (an ape's face, palms and chest).
 */
export function regionsByBone(src, boneNames, regions, bare = null) {
  const SI = src.skinIndex, SW = src.skinWeight, N = src.normal;
  const byBone = boneNames.map((b) => regionOfBone(b));
  return (i) => {
    if (bare && bare(i)) return null;
    let best = 0, bw = -1;
    for (let s = 0; s < 4; s++) {
      const w = SW.getComponent(i, s);
      if (w > bw) (bw = w), (best = SI.getComponent(i, s));
    }
    return vertexRegion(byBone[best] ?? null, N.getY(i), regions);
  };
}

/** A merged creature's vertex regions (render/animals.js mergeCreature: its fur's parts, groomRest's part). */
export function regionsByPart(rest, regions) {
  return (i) => vertexRegion(regionOfPart(rest.part[i]), rest.nrm[i * 3 + 1], regions);
}

/* ───────────────────────── the material ───────────────────────── */

const MATS = new Map();
const STRANDS = COAT_RULES.card.strands.toFixed(1);
// (WP-FURCLOSE2: the fringe's numbers, rules fur.json fringe)
const FR = FUR_RULES.fringe;
/** The fringe's rules (fur.json fringe). */
export const FRINGE = FR;
const gl = (x) => (Number.isInteger(x) ? x.toFixed(1) : String(+x.toFixed(5)));
const FR_SOFT = gl(FR.soft); // (in strands: sx's unit)
let DEPTH = null;
/** (FEAT-346) the cards' depth material for their shadow, shared (render/cardShadows.js). */
const coatDepth = () => (DEPTH ??= coatCardDepth(COAT_RULES.card.strands));
/**
 * The cards' material: the library's 'organic' (render/materials.js), its colours by vertex, the card cut into
 * `strands` tapering strands (each its own length), darker at the root (in the coat's shade); pattern 1 or 2: a
 * Holstein's patches or a dapple grey's dapples over it by where its root lies (the hide's own, render/beasts.js);
 * 10 + a cat's coat pattern (WP-ONELOOK, FEAT-469: 11 a tabby's, 12 a tiger's stripes, 13 a leopard's rosettes and
 * spots, patch their colour): the shells' own function (render/furShade.js COAT_PATTERN_GLSL) at the card's place in its
 * part's frame by its aCq (catPatternOf), off its pale belly, so the stripes run on through the cards and the fringe's
 * fins to the outline. Shared, one a pattern.
 */
export function coatCardMaterial(pattern = 0, patch = [0.03, 0.03, 0.03]) {
  const key = `${pattern}|${patch.map((x) => x.toFixed(3)).join(',')}`;
  let m = MATS.get(key);
  if (m) return m;
  m = matUnique('organic', { color: 0xffffff, rough: 0.82, metal: 0, vary: 0, maps: false, side: THREE.DoubleSide, vertexColors: true });
  const U = { uPattern: { value: pattern }, uPatch: { value: new THREE.Color(...patch) } };
  // (the WebGPU path's port reads them: render/tslLook.js coatCardNode)
  m.userData.coat = { ...U, strands: COAT_RULES.card.strands };
  // (WP-FURCLOSE2: the strands' soft edges, alpha to coverage where there are samples: render/furClose.js)
  furCloseMaterial(m);
  patchShader(m, 'coatCards:card', (sh) => {
    Object.assign(sh.uniforms, U, FC_U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aCu;\nattribute vec4 aCq;\nvarying vec3 vCu;\nvarying vec3 vCP;\nvarying vec4 vCq;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCu = aCu;\nvCP = position;\nvCq = aCq;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uPattern;
uniform vec3 uPatch;
varying vec3 vCu;
varying vec3 vCP;
varying vec4 vCq;
${FUR_CLOSE_GLSL}
vec3 ccT = vec3(0.0, 1.0, 0.0);
float ccAlong = 1.0;
float ccFin = 0.0;
float cH(float x) { return fract(sin(x * 127.1 + 311.7) * 43758.5453); }
// (the 3-D hash, value noise and cells: render/animals.js furMaterial's own, the cats' pattern's, COAT_PATTERN_GLSL)
float fh(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float vn(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(fh(i), fh(i + vec3(1, 0, 0)), f.x), mix(fh(i + vec3(0, 1, 0)), fh(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(fh(i + vec3(0, 0, 1)), fh(i + vec3(1, 0, 1)), f.x), mix(fh(i + vec3(0, 1, 1)), fh(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float worley(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  float d = 1.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 o = vec3(float(x), float(y), float(z));
    vec3 r = o + vec3(fh(i + o), fh(i + o + 1.3), fh(i + o + 2.7)) * 0.8 - f;
    d = min(d, dot(r, r));
  }
  return sqrt(d);
}
${COAT_PATTERN_GLSL}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
#ifdef VEL_OUT
velReactive = VEL_R_HAIR; // (the TAA's reactive mask: less history on a card's thin strands, render/velocity.js)
#endif
{
  // the card cut into strands: each its own length, tapering to its tip; darker at the root (the coat's shade)
  float sx = vCu.x * ${STRANDS};
  // (WP-FURCLOSE2: the derivatives first: the pixel across and along, the strand's way on the screen for its highlight)
  float ccWx = max(fwidth(sx), ${FR_SOFT}), ccWy = max(fwidth(vCu.y), 1e-4);
  ccT = normalize(dFdx(-vViewPosition) * dFdx(vCu.y) + dFdy(-vViewPosition) * dFdy(vCu.y) + vec3(1e-7));
  float sid = floor(sx);
  float sl = 0.55 + 0.45 * cH(sid + vCu.z * 97.0);
  float along = vCu.y / sl;
  float shw = 0.42 * (1.0 - along) + 0.05;
  // (WP-FURCLOSE3: a fin's strands thinner)
  ccFin = vCu.z > 1.5 ? 1.0 : 0.0;
  shw *= mix(1.0, ${gl(FR.width)}, ccFin);
  // (its coverage: across by its width over the pixel, along to its tip; soft, not a hard cut)
  float ccA = clamp((shw - abs(fract(sx) - 0.5)) / ccWx + 0.5, 0.0, 1.0) * clamp((sl - vCu.y) / ccWy + 0.5, 0.0, 1.0);
  if (vCu.z > 1.5) {
    // (a fin, WP-FURCLOSE2: seen where the surface turns away from the eye, close up only; WP-FURCLOSE3: its tips fading)
    float sil = 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition)));
    ccA *= smoothstep(${gl(FR.sil[0])}, ${gl(FR.sil[1])}, sil) * (1.0 - smoothstep(${gl(FR.near)}, ${gl(FR.far)}, length(vViewPosition)));
    ccA *= 1.0 - smoothstep(${gl(1 - FR.tip)}, 1.0, along);
  }
  if (uFcAa.x > 0.5) {
    if (ccA < ${gl(FUR_RULES.close.msaaCut)}) discard;
    diffuseColor.a = ccA;
  } else if (ccA <= fcDither()) discard;
  ccAlong = clamp(along, 0.0, 1.0);
  vec3 c = diffuseColor.rgb;
  if (uPattern > 0.5 && uPattern < 1.5) {
    float n = vn(vCP * 2.4 + 3.1) * 0.72 + vn(vCP * 7.5 + 1.7) * 0.28;
    c = mix(c, uPatch, smoothstep(0.5, 0.53, n));
  } else if (uPattern > 1.5 && uPattern < 2.5) {
    c = mix(c * 1.1, c * 0.68, smoothstep(0.28, 0.55, worley(vCP * 10.0)));
  } else if (uPattern > 10.5) {
    // (WP-ONELOOK: a cat's stripes or spots (uPattern 10 + its coat's), the shells' own function at the card's own place in
    // its part's frame: vCq the part + 10 × its axis, its normal's y, its scale, its offset along; uPatch the stripes' colour)
    float cqAx = step(9.5, vCq.x), cqPart = vCq.x - 10.0 * cqAx;
    vec3 cqP = vCP / max(vCq.z, 1e-4);
    float cqAlong = (cqAx < 0.5 ? cqP.z : cqP.y) + vCq.w;
    c = mix(c, uPatch, coatStripe(cqP, cqAlong, cqPart, vCq.y, uPattern - 10.0) * (1.0 - coatBelly(cqPart, vCq.y)));
  }
  c *= (${gl(FR.ao)} + ${gl(1 - FR.ao)} * ccAlong) * (0.9 + 0.2 * cH(sid * 7.3 + vCu.z * 31.0));
  diffuseColor.rgb = c;
}`,
      )
      // (WP-FURCLOSE3: a fin's shading normal turned towards the eye, rules fringe.face: seen edge on at the outline, its
      // grazing sheen and reflection had made it white)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
if (ccFin > 0.5) normal = normalize(normal + normalize(vViewPosition) * ${gl(FR.face)});`)
      // (WP-FURCLOSE2: two lobes along the strand, each directional light's, rules fur.json fringe.kk)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
{
  vec3 ccV = normalize(vViewPosition);
  for (int ci = 0; ci < NUM_DIR_LIGHTS; ci++) {
    vec3 ccL = directionalLights[ci].direction;
    float t1 = dot(ccT, normalize(ccL + ccV));
    float sn = sqrt(max(0.0, 1.0 - t1 * t1));
    float nl = clamp(dot(normal, ccL) * 0.5 + 0.5, 0.0, 1.0);
    reflectedLight.directSpecular += directionalLights[ci].color * nl * (pow(sn, ${gl(FR.kk[0])}) * ${gl(FR.kk[1])} + pow(sn, ${gl(FR.kk[0] * 0.35)}) * ${gl(FR.kk[2])} * diffuseColor.rgb) * (0.35 + 0.65 * ccAlong) * mix(1.0, ${gl(FR.shine)}, ccFin);
  }
}
#endif`);
  });
  m.customProgramCacheKey = () => 'coat-card-v4';
  MATS.set(key, m);
  return m;
}

/* ───────────────────────── on a creature ───────────────────────── */

const IDENTITY = new THREE.Matrix4();
/** A creature's card mesh over its skeleton (bind: the body's bind matrix), hidden till it is near. → the mesh. */
export function attachCoatCards(F, geo, skeleton, material, bind = IDENTITY, parent = F.root) {
  const mesh = new THREE.SkinnedMesh(geo, material);
  mesh.name = 'coatCards';
  mesh.bind(skeleton, bind);
  mesh.receiveShadow = true;
  // (FEAT-346, AAA A12: its opacity shadow, the pool on the body under the coat, on the tiers with the near cascades: render/cardShadows.js)
  mesh.customDepthMaterial = coatDepth();
  cardShadow(mesh);
  mesh.visible = false;
  mesh.frustumCulled = false; // (its body's culling decides: the cards drawn only with it, near)
  mesh.userData.shared = !!geo.userData.shared;
  mesh.userData.fittedMaterial = true; // (its material the library's, shared: not freed with the creature, render/animals.js)
  parent.add(mesh);
  F.coatCards = mesh;
  return mesh;
}

/** n of a creature's cards drawn (0: none, the mesh hidden). */
export function setCoatCards(F, n) {
  const m = F.coatCards;
  if (!m) return 0;
  const k = Math.min(n, m.geometry.userData.cards ?? 0);
  m.visible = k > 0;
  m.geometry.setDrawRange(0, k * 6);
  return k;
}

/* ───────────────────────── the fringe's fins (WP-FURCLOSE2) ───────────────────────── */

const _fa = new THREE.Vector3(), _fb = new THREE.Vector3(), _fna = new THREE.Vector3(), _fnb = new THREE.Vector3(), _fda = new THREE.Vector3(), _fdb = new THREE.Vector3();
const _ft = new THREE.Vector3();
/**
 * A fin's strand way at a vertex (WP-FURCLOSE3): the coat's way w laid on the surface (its part along the normal n taken
 * out; where it is along n, down the surface, else any way along it), rising off it by fringe.lift: combed with the groom,
 * not standing out along the normal. Into out (w and out may be the same vector).
 */
export function finWay(n, w, out) {
  _ft.copy(w).addScaledVector(n, -w.dot(n));
  if (_ft.lengthSq() < 1e-6) {
    _ft.set(0, -1, 0).addScaledVector(n, n.y);
    if (_ft.lengthSq() < 1e-6) _ft.set(1, 0, 0).addScaledVector(n, -n.x);
  }
  _ft.normalize();
  return out.copy(_ft).multiplyScalar(1 - FR.lift).addScaledVector(n, FR.lift).normalize();
}

/**
 * The fins over a geometry's edges (rules fur.json fringe): src { position, normal, index?, skinIndex?, skinWeight? } (its
 * attributes, the shells' own); o: lenOf(i) the fur's length at a vertex (m; under fringe.minLen: no fin there), colourOf(i)
 * → [root rgb, tip rgb] (linear), wayOf(i, v) the coat's way there into v (the vertex's own frame; default its normal),
 * seed, max (fringe.maxEdges: past it a random subset), patternOf(i) (WP-ONELOOK: a cat's pattern's inputs at a vertex, aCq,
 * as coatCardGeometry's: its strands take the shells' stripes and spots). Each edge of the triangles once, both its ends furred: a quad from
 * its two roots (sunk fringe.rise × the length) out to its tips (fringe.len × the length, along the coat's way laid on the
 * surface, rising by fringe.lift: finWay), its strands fringe.spacing apart (aCu.x across in the cards' strands), aCu.z over 1.5 (a fin, not a card:
 * render/coatCards.js's shader shows it only at the outline), its normal the surface's at each end; skinned as its ends.
 * → a BufferGeometry (as coatCardGeometry's) with userData.fins its count.
 */
export function coatFinGeometry(src, { lenOf, colourOf, wayOf = null, seed = 1, max = FR.maxEdges, patternOf = null } = {}) {
  const P = src.position, N = src.normal, I = src.index ?? null, SI = src.skinIndex ?? null, SW = src.skinWeight ?? null;
  const nv = P.count, nt = I ? I.count : nv;
  const L = new Float32Array(nv);
  for (let i = 0; i < nv; i++) L[i] = Math.max(0, +lenOf(i) || 0);
  const seen = new Set(), E = [];
  for (let t = 0; t + 2 < nt; t += 3)
    for (let e = 0; e < 3; e++) {
      const a = I ? I.getX(t + e) : t + e, b = I ? I.getX(t + ((e + 1) % 3)) : t + ((e + 1) % 3);
      if (a === b || L[a] < FR.minLen || L[b] < FR.minLen) continue;
      const k = Math.min(a, b) * nv + Math.max(a, b);
      if (seen.has(k)) continue;
      seen.add(k);
      E.push(a, b);
    }
  let m = E.length / 2;
  if (m > max) {
    // (a random subset, seeded: the first max of a partial shuffle)
    const rnd = seeded(seed + 17);
    for (let k = 0; k < max; k++) {
      const j = k + Math.floor(rnd() * (m - k));
      [E[k * 2], E[j * 2]] = [E[j * 2], E[k * 2]];
      [E[k * 2 + 1], E[j * 2 + 1]] = [E[j * 2 + 1], E[k * 2 + 1]];
    }
    m = max;
  }
  const pos = new Float32Array(m * 12), nrm = new Float32Array(m * 12), col = new Float32Array(m * 12), cu = new Float32Array(m * 12);
  const cq = patternOf ? new Float32Array(m * 16) : null;
  const si = SI ? new Uint16Array(m * 16) : null, sw = SW ? new Float32Array(m * 16) : null;
  const idx = new Uint32Array(m * 6);
  const per = FR.spacing * COAT_RULES.card.strands;
  const rnd = seeded(seed);
  const put = (o, p, n, c, u, v, z, i) => {
    pos.set([p.x, p.y, p.z], o * 3);
    nrm.set([n.x, n.y, n.z], o * 3);
    col.set(c, o * 3);
    cu.set([u, v, z], o * 3);
    if (cq) cq.set(patternOf(i), o * 4);
    if (si) for (let s = 0; s < 4; s++) (si[o * 4 + s] = SI.getComponent(i, s)), (sw[o * 4 + s] = SW.getComponent(i, s));
  };
  for (let k = 0; k < m; k++) {
    const a = E[k * 2], b = E[k * 2 + 1];
    _fa.fromBufferAttribute(P, a);
    _fb.fromBufferAttribute(P, b);
    _fna.fromBufferAttribute(N, a).normalize();
    _fnb.fromBufferAttribute(N, b).normalize();
    if (wayOf) wayOf(a, _fda), wayOf(b, _fdb);
    else _fda.copy(_fna), _fdb.copy(_fnb);
    finWay(_fna, _fda, _fda);
    finWay(_fnb, _fdb, _fdb);
    const la = L[a] * FR.len, lb = L[b] * FR.len, ue = _fa.distanceTo(_fb) / per, z = 2 + rnd();
    const [ra, ta] = colourOf(a), [rb, tb] = colourOf(b);
    const o = k * 4;
    put(o, _x.copy(_fa).addScaledVector(_fna, -FR.rise * la), _fna, ra, 0, 0, z, a);
    put(o + 1, _x.copy(_fb).addScaledVector(_fnb, -FR.rise * lb), _fnb, rb, ue, 0, z, b);
    put(o + 2, _x.copy(_fa).addScaledVector(_fda, la), _fna, ta, 0, 1, z, a);
    put(o + 3, _x.copy(_fb).addScaledVector(_fdb, lb), _fnb, tb, ue, 1, z, b);
    idx.set([o, o + 2, o + 1, o + 1, o + 2, o + 3], k * 6);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aCu', new THREE.BufferAttribute(cu, 3));
  if (cq) g.setAttribute('aCq', new THREE.BufferAttribute(cq, 4));
  if (si) g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)), g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.userData.fins = m;
  g.userData.finEdges = E.slice(0, m * 2);
  return g;
}

/**
 * A creature's fin mesh (hidden till it is close: setCoatFins): skinned over skeleton (bind its bind matrix) where given,
 * else a rigid mesh under parent (a parted creature's part). Casts no shadow (the shells and cards cast the coat's). → it.
 */
export function attachCoatFins(F, geo, { skeleton = null, bind = IDENTITY, parent = F.root, material = coatCardMaterial() } = {}) {
  const mesh = skeleton ? new THREE.SkinnedMesh(geo, material) : new THREE.Mesh(geo, material);
  if (skeleton) mesh.bind(skeleton, bind);
  mesh.name = 'coatFins';
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.visible = false;
  mesh.frustumCulled = false; // (its body's culling decides: drawn only with it, close)
  mesh.userData.shared = !!geo.userData.shared;
  mesh.userData.fittedMaterial = true; // (the library's material, shared: not freed with the creature)
  parent.add(mesh);
  (F.coatFins ??= []).push(mesh);
  return mesh;
}

/** A creature's fins shown (on) or hidden. → how many meshes. */
export function setCoatFins(F, on) {
  for (const m of F?.coatFins ?? []) m.visible = !!on;
  return F?.coatFins?.length ?? 0;
}

/**
 * A merged cat's coat pattern on its cards and fins (WP-ONELOOK, FEAT-469: a tabby's, a tiger's stripes, a leopard's
 * spots, its fur material's uPattern 1..3, render/animals.js furMaterial): → { material (the cards' material for 10 + the
 * pattern, its stripes' colour), patternOf(i) (the fur's own inputs at a vertex: its part and axis, its normal's y, its
 * scale, its offset along: aFurA, aFurB, the normal as the shells read them) }, or null (no pattern: a dog's, a plain coat).
 */
export function catPatternOf(fur) {
  const U = fur?.material?.userData?.furU, A = fur?.geometry?.attributes;
  const pat = Math.round(U?.uPattern?.value ?? 0);
  if (!(pat >= 1 && pat <= 3) || !A?.aFurA || !A.aFurB || !A.normal) return null;
  const s = U.uStripe.value;
  return {
    material: coatCardMaterial(10 + pat, [s.r, s.g, s.b]),
    patternOf: (i) => [Math.round(A.aFurA.getY(i)) + 10 * (A.aFurB.getX(i) > 0.5 ? 1 : 0), A.normal.getY(i), A.aFurA.getZ(i), A.aFurB.getY(i)],
  };
}

/** A merged creature's fins (its fur mesh: render/animals.js mergeCreature; the colours its fur material's, userData.finColour). */
function buildMergedFins(F, fur, regions, seed, cat = null) {
  const g = fur.geometry, GR = g.userData.groomRest, R = GR.rot, A = g.attributes;
  const col = fur.material?.userData?.finColour;
  const flows = kindFlows(null), byPart = regionsByPart(GR, regions), rn = [0, 0, 0], gc = A.aGCol;
  const colourOf = (i) => {
    let c = col ? col(GR.part[i], GR.nrm[i * 3 + 1]) : hexLinear(regions?.[byPart(i)]?.tip) ?? [0.3, 0.25, 0.2];
    // (the groom's paint over it, as the shells': furGroom.js GROOM_COLOUR)
    if (gc && gc.getW(i) > 0) c = c.map((x, k) => x + ([gc.getX(i), gc.getY(i), gc.getZ(i)][k] - x) * gc.getW(i));
    return [c.map((x) => x * 0.9), c];
  };
  const geo = coatFinGeometry({ ...A, index: g.index }, {
    seed,
    patternOf: cat?.patternOf ?? null,
    lenOf: (i) => A.aFurA.getX(i) * (A.aGroom ? A.aGroom.getX(i) : 1),
    colourOf,
    // (the coat's way: its region's lie back along the body, as its cards', into the part's frame)
    wayOf: (i, v) => {
      rn[0] = GR.nrm[i * 3];
      rn[1] = GR.nrm[i * 3 + 1];
      rn[2] = GR.nrm[i * 3 + 2];
      const r = regions?.[byPart(i)];
      const w = leanDir(rn, flows[byPart(i)] ?? BACK, r?.lie ?? 0.6);
      const b = GR.bone[i] * 9;
      v.set(R[b] * w[0] + R[b + 1] * w[1] + R[b + 2] * w[2], R[b + 3] * w[0] + R[b + 4] * w[1] + R[b + 5] * w[2], R[b + 6] * w[0] + R[b + 7] * w[1] + R[b + 8] * w[2]);
    },
  });
  if (!geo.userData.fins) return null;
  return attachCoatFins(F, geo, { skeleton: fur.skeleton, bind: fur.bindMatrix, parent: fur.parent ?? F.root, ...(cat ? { material: cat.material } : {}) });
}

/** A parted creature's part numbers (render/dogs.js, render/animals.js furMaterial's part) as the coat's regions. */
const PART_REGION = ['trunk', 'leg', 'head', 'tail', 'muzzle', 'mane', 'pale'];
const _pq = new THREE.Quaternion(), _pi = new THREE.Matrix4(), _x4 = new THREE.Matrix4();
/**
 * A parted creature's fins (human.html's dog: render/dogs.js buildDog, its parts not merged): each furred part (an
 * InstancedMesh of its shells, aFurK) its own rigid fins under it, its length the part's fur × aFurK, its way the coat's
 * by its part (fur.json flow, the rest frame's: down and back; WP-FURCLOSE3) turned into the part's own frame as it stands
 * now (call it in its rest pose, as it is built), its colour its fur material's (userData.finColour, by the part's own
 * normal as its shader has it). F.coatFins, shown. → how many fins.
 */
export function buildPartFins(F, seed = 1) {
  const parts = [];
  F.root.traverse((o) => o.isInstancedMesh && o.geometry?.attributes?.aFurK && o.material?.userData?.fur && parts.push(o));
  let n = 0;
  const flows = kindFlows(null);
  F.root.updateMatrixWorld(true);
  _pi.copy(F.root.matrixWorld).invert();
  parts.forEach((o, k) => {
    const g = o.geometry, A = g.attributes, fu = o.material.userData.fur;
    // (the coat's way by its part, from the creature's rest frame into the part's)
    _x4.multiplyMatrices(_pi, o.matrixWorld).decompose(_fa, _pq, _fb);
    _pq.invert();
    const flow = new THREE.Vector3(...(flows[PART_REGION[Math.round(fu.part)] ?? 'trunk'] ?? BACK)).applyQuaternion(_pq);
    const col = o.material.userData.finColour;
    const colourOf = (i) => {
      const c = col ? col(fu.part, A.normal.getY(i)) : [0.3, 0.25, 0.2];
      return [c.map((x) => x * 0.9), c];
    };
    const geo = coatFinGeometry({ position: A.position, normal: A.normal, index: g.index }, {
      seed: seed + k * 101,
      lenOf: (i) => fu.furLen * A.aFurK.getX(i),
      colourOf,
      wayOf: (i, v) => v.copy(flow),
    });
    if (!geo.userData.fins) return;
    const mesh = attachCoatFins(F, geo, { parent: o });
    mesh.userData.recolour = () => {
      const C = geo.attributes.color, E = geo.userData.finEdges;
      for (let e = 0; e < geo.userData.fins; e++) {
        const [ra, ta] = colourOf(E[e * 2]), [rb, tb] = colourOf(E[e * 2 + 1]);
        C.array.set([...ra, ...rb, ...ta, ...tb], e * 12);
      }
      C.needsUpdate = true;
    };
    mesh.visible = true;
    n += geo.userData.fins;
  });
  return n;
}
/** A parted creature's fins' colours again (its fur materials' colours changed: human.html's coat colour). */
export function recolourPartFins(F) {
  for (const m of F?.coatFins ?? []) m.userData.recolour?.();
}

/* ───────────────────────── by kind of body ───────────────────────── */

const attr = (a, n) => new THREE.BufferAttribute(a, n);

/**
 * A merged creature's cards (a dog, a cat, a squirrel: render/animals.js mergeCreature, its fur mesh's groomRest: each
 * vertex in its part's frame, its rest normal, its part). false: none (no fur mesh, or a bare coat).
 */
export function buildMergedCards(F, regions, seed = 1) {
  const fur = F.shells?.find((m) => m.geometry?.userData?.groomRest);
  if (!fur) return false;
  const g = fur.geometry, GR = g.userData.groomRest, R = GR.rot;
  const Z = coatZones(F.groom?.zones);
  // (WP-HUMANLABFIX: no card where the fur is short round the eyes and the nose, render/furClose.js shortFaceFur: they show)
  const byPart = regionsByPart(GR, regions), face = GR.face;
  const regionOf = face ? (i) => (face[i] < FUR_FACE.card ? null : byPart(i)) : byPart;
  // (WP-ONELOOK: a cat's stripes or spots on its cards and fins as on its shells)
  const cat = catPatternOf(fur);
  const geo = coatCardGeometry(g.attributes, regionOf, regions, MAX_COAT_CARDS, {
    seed,
    patternOf: cat?.patternOf,
    ...(Z ? { zones: Z, rest: (i) => [GR.rest[i * 3], GR.rest[i * 3 + 1], GR.rest[i * 3 + 2]] } : {}),
    restNormal: (i, out) => ((out[0] = GR.nrm[i * 3]), (out[1] = GR.nrm[i * 3 + 1]), (out[2] = GR.nrm[i * 3 + 2])),
    // (the rest frame into the part's: its rotation's columns, render/animals.js groomRest.rot)
    toLocal: (i, v) => {
      const b = GR.bone[i] * 9, x = v.x, y = v.y, z = v.z;
      v.set(R[b] * x + R[b + 1] * y + R[b + 2] * z, R[b + 3] * x + R[b + 4] * y + R[b + 5] * z, R[b + 6] * x + R[b + 7] * y + R[b + 8] * z);
    },
  });
  if (!geo.userData.cards) return (F.noCoatCards = true), false;
  attachCoatCards(F, geo, fur.skeleton, cat?.material ?? coatCardMaterial(), fur.bindMatrix, fur.parent ?? F.root);
  // (WP-FURCLOSE2: its fringe's fins, shown close up by the rung)
  buildMergedFins(F, fur, regions, seed, cat);
  return true;
}

/**
 * A hoofed animal's or a fox's cards (render/beasts.js: its hide skinned over its bones, its coat's colours by vertex):
 * the regions by bone, the hide's own colours, a Holstein's patches or a dapple grey's by its pattern; shared by its
 * template (its species, coat and variant) when it has no groom of its own. A bare hide (the elephant's) none.
 */
export function buildBeastCards(F, regions, { own = false, pattern = 0, patch = [0.03, 0.03, 0.03] } = {}) {
  const T = F.T;
  if (!T || T.bare) return (F.noCoatCards = true), false;
  let geo = own ? null : T.coatCardGeo;
  if (!geo) {
    const H = T.lods[0].attributes;
    // (the way its coat lies: its own groom's flow over its kind's where it has one, WP-GROOM2 render/beasts.js setBeastGroom)
    // (WP-FURBRUSH: its own groom's painted zones: no card on a shaved patch)
    const Z = own ? coatZones(normalizeGroom(F.groomOwn, 'animal')?.zones) : null, HP = H.position.array;
    geo = coatCardGeometry(H, regionsByBone(H, T.bones.map((b) => b.name), regions), regions, MAX_COAT_CARDS, { vertexColour: !!H.color, flows: own ? F.flows ?? T.flows : T.flows, ...(Z ? { zones: Z, rest: (i) => [HP[i * 3], HP[i * 3 + 1], HP[i * 3 + 2]] } : {}) });
    if (!own) (geo.userData.shared = true), (T.coatCardGeo = geo);
  }
  if (!geo.userData.cards) return (F.noCoatCards = true), false;
  const material = coatCardMaterial(pattern === 1 || pattern === 2 ? pattern : 0, patch);
  attachCoatCards(F, geo, F.skeleton, material);
  // (WP-FURCLOSE2: its fringe's fins over the hide's edges, shared by its template as its cards; shown close up by the rung)
  let fins = own ? null : T.coatFinGeo;
  if (!fins) {
    const H = T.lods[0], A = H.attributes, C = A.color, K = (F.lods ?? T.lods)[0].attributes;
    const lean = FUR_RULES.hide.lean;
    fins = coatFinGeometry({ position: A.position, normal: A.normal, index: H.index, skinIndex: A.skinIndex, skinWeight: A.skinWeight }, {
      lenOf: (i) => (A.aHair ? A.aHair.getX(i) : 0) * (K.aKindG ? K.aKindG.getX(i) : 1),
      colourOf: (i) => {
        const c = C ? [C.getX(i), C.getY(i), C.getZ(i)] : [0.3, 0.25, 0.2];
        return [c.map((x) => x * 0.9), c];
      },
      // (the shells' own way: out along the normal and its kind's flow, render/beasts.js BEAST_HAIR_OFFSET)
      wayOf: (i, v) => v.fromBufferAttribute(A.normal, i).addScaledVector(_x.fromBufferAttribute(K.aKindF ?? A.normal, i), K.aKindF ? lean : 0).normalize(),
    });
    if (!own) (fins.userData.shared = true), (T.coatFinGeo = fins);
  }
  if (fins.userData.fins) attachCoatFins(F, fins, { skeleton: F.skeleton, material });
  return true;
}

/**
 * An ape's or a monkey's cards over its coarsest sculpt (render/apes.js, render/monkeys.js: M its arrays, its bones'
 * names): none where the sculpt is bare (the face, the palms, a gorilla's chest), the sculpt's own colours (a
 * silverback's saddle). Kept on its template T (one a build). WP-APEFUR (FEAT-377): Z the coat zones it is drawn with
 * (sim/coatZones.js coatZones: its species' coat's, or its own groom's; render/apes.js sculptCards): no card where its coat is
 * shaved, its regions those of that groom, its colours (colour: the shells' under the zones' paint); one set of cards a template for each (kept by Z, the same object for the same zones).
 */
export function buildSculptCards(F, T, M, boneNames, regions, Z = null, colour = null) {
  if (!M) return false;
  T.coatCardGeos ??= new WeakMap();
  let geo = Z ? T.coatCardGeos.get(Z) : T.coatCardGeo;
  if (!geo) {
    const src = { position: attr(M.position, 3), normal: attr(M.normal, 3), skinIndex: attr(M.skinIndex, 4), skinWeight: attr(M.skinWeight, 4), color: attr(Z && colour ? colour : M.color, 3) };
    const P = M.position;
    const zo = Z ? { zones: Z, rest: (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]] } : {};
    geo = coatCardGeometry(src, regionsByBone(src, boneNames, regions, (i) => M.bare[i] > 0.5 || !(M.fur[i] > 0)), regions, MAX_COAT_CARDS, { vertexColour: true, flows: T.kindGroom?.flows, ...zo });
    geo.userData.shared = true;
    if (Z) T.coatCardGeos.set(Z, geo);
    else T.coatCardGeo = geo;
  }
  if (!geo.userData.cards) return (F.noCoatCards = true), false;
  attachCoatCards(F, geo, F.skeleton, coatCardMaterial(), new THREE.Matrix4());
  return true;
}

/** Whether the creatures' coats are read from their entries (sim/groomPresets.js): a creature's cards wait for them. */
export const coatsRead = () => Object.keys(builtinGroomPresets()).length > 0;

/**
 * A creature's groom regions (sim/groom.js resolveGroom): its own groom, else its species' kept preset (the Rig's), else
 * its entry's coat (FEAT-275: read once, loadSpeciesPresets), else the base's (no colours: the body's own then).
 * overKind (a hoofed beast's, WP-GROOM2): its own groom over its kind's coat, only the fields it sets
 * (sim/kindGroom.js beastGroom), not instead of it.
 */
export function creatureRegions(kind, ctx, stored, models, { overKind = false } = {}) {
  const sp = ctx.species ?? (kind === 'dog' ? 'dog' : null);
  const coat = ctx.coat ?? ctx.breed;
  const K = groomPresetOf(sp, coat) ?? builtinGroomPresets()[`${sp}/${coat}`]?.groom ?? null;
  const g = overKind && stored ? beastGroom(K, null, stored).groom : stored ?? K;
  return resolveGroom(kind, ctx, g, models).regions;
}

/** A creature's cards taken off (its groom changed, WP-GROOM2: made again by its rung when it is near). */
export function dropCoatCards(F) {
  const m = F?.coatCards;
  F.noCoatCards = false;
  // (its fins with them, WP-FURCLOSE2)
  for (const f of F?.coatFins ?? []) {
    f.parent?.remove(f);
    if (!f.geometry.userData.shared) f.geometry.dispose();
  }
  if (F) F.coatFins = null;
  if (!m) return;
  m.parent?.remove(m);
  if (!m.geometry.userData.shared) m.geometry.dispose();
  F.coatCards = null;
}

/**
 * A renderer's rung of cards (sim/coatCards.js): its share of the tier's budget; each frame apply(entries, build):
 * entries [{ F, d, size, length }] (its creatures drawn now), build(F, entry) makes F.coatCards (false: not yet, its body
 * still coming); the near ones within the budget get their cards, the rest none. stats { creatures, cards }.
 */
export class CoatCardRung {
  constructor(share = 1) {
    this.share = share;
    this.T = coatTier('medium');
    this.stats = { creatures: 0, cards: 0 };
    loadSpeciesPresets().catch(() => {});
  }
  setTier(name) {
    this.T = coatTier(name);
  }
  apply(entries, build) {
    // (a bare coat, a body with no fur mesh: none, and no share of the budget)
    entries = entries.filter((e) => !e.F.noCoatCards);
    const pick = pickCoatCards(entries, this.T, this.share);
    const on = new Map(pick.map((p) => [p.e.F, p.cards]));
    let cards = 0, creatures = 0;
    for (const e of entries) {
      const n = on.get(e.F) ?? 0;
      if (n > 0 && !e.F.coatCards && build(e.F, e) === false) continue;
      const k = setCoatCards(e.F, n);
      if (k > 0) (cards += k), creatures++;
      // (WP-FURCLOSE2: its fringe's fins within fringe.far, with its cards)
      setCoatFins(e.F, k > 0 && e.d < FR.far);
    }
    this.stats.cards = cards;
    this.stats.creatures = creatures;
    return this.stats;
  }
}

