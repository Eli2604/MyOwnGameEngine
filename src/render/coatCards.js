import * as THREE from 'three';
import { matUnique } from './materials.js';
import { patchShader } from './shaderPatch.js';
import { coatCardDepth, cardShadow } from './cardShadows.js';
import { furCardLayout, leanDir, regionOfBone, regionOfPart, vertexRegion, pickCoatCards, coatTier, COAT_RULES } from '../sim/coatCards.js';
import { resolveGroom } from '../sim/groom.js';
import { kindFlows, beastGroom } from '../sim/kindGroom.js';
import { coatZones, coatAt } from '../sim/coatZones.js';
import { HAIR_MASK } from '../sim/hairMask.js';
import { normalizeGroom } from '../sim/groom.js';
import { builtinGroomPresets, groomPresetOf, loadSpeciesPresets } from '../sim/groomPresets.js';
import { FUR_FACE } from './furClose.js';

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
 *                                                       grey's: as render/beasts.js paints the hide under them)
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
 *    no card where the coat is shaved (its grow under hairMask.json creature.cardGrow).
 * → a BufferGeometry: position, normal, skinIndex, skinWeight, color, aCu (across, along, the card's seed); 4 vertices
 * and 2 triangles a card; userData.cards.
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
      for (let s = 0; s < 4; s++) (si[o * 4 + s] = SI.getComponent(i, s)), (sw[o * 4 + s] = SW.getComponent(i, s));
    });
    idx.set([k * 4, k * 4 + 2, k * 4 + 1, k * 4 + 1, k * 4 + 2, k * 4 + 3], k * 6);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aCu', new THREE.BufferAttribute(cu, 3));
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
let DEPTH = null;
/** (FEAT-346) the cards' depth material for their shadow, shared (render/cardShadows.js). */
const coatDepth = () => (DEPTH ??= coatCardDepth(COAT_RULES.card.strands));
/**
 * The cards' material: the library's 'organic' (render/materials.js), its colours by vertex, the card cut into
 * `strands` tapering strands (each its own length), darker at the root (in the coat's shade); pattern 1 or 2: a
 * Holstein's patches or a dapple grey's dapples over it by where its root lies (the hide's own, render/beasts.js).
 * Shared, one a pattern.
 */
export function coatCardMaterial(pattern = 0, patch = [0.03, 0.03, 0.03]) {
  const key = `${pattern}|${patch.map((x) => x.toFixed(3)).join(',')}`;
  let m = MATS.get(key);
  if (m) return m;
  m = matUnique('organic', { color: 0xffffff, rough: 0.82, metal: 0, vary: 0, maps: false, side: THREE.DoubleSide, vertexColors: true });
  const U = { uPattern: { value: pattern }, uPatch: { value: new THREE.Color(...patch) } };
  // (the WebGPU path's port reads them: render/tslLook.js coatCardNode)
  m.userData.coat = { ...U, strands: COAT_RULES.card.strands };
  patchShader(m, 'coatCards:card', (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aCu;\nvarying vec3 vCu;\nvarying vec3 vCP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCu = aCu;\nvCP = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uPattern;
uniform vec3 uPatch;
varying vec3 vCu;
varying vec3 vCP;
float cH(float x) { return fract(sin(x * 127.1 + 311.7) * 43758.5453); }
float cH3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float cN(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(cH3(i), cH3(i + vec3(1, 0, 0)), f.x), mix(cH3(i + vec3(0, 1, 0)), cH3(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(cH3(i + vec3(0, 0, 1)), cH3(i + vec3(1, 0, 1)), f.x), mix(cH3(i + vec3(0, 1, 1)), cH3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float cW(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  float d = 1.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 o = vec3(float(x), float(y), float(z));
    vec3 r = o + vec3(cH3(i + o), cH3(i + o + 1.3), cH3(i + o + 2.7)) * 0.8 - f;
    d = min(d, dot(r, r));
  }
  return sqrt(d);
}`,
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
  float sid = floor(sx);
  float sl = 0.55 + 0.45 * cH(sid + vCu.z * 97.0);
  float along = vCu.y / sl;
  float shw = 0.42 * (1.0 - along) + 0.05;
  if (along > 1.0 || abs(fract(sx) - 0.5) > shw) discard;
  vec3 c = diffuseColor.rgb;
  if (uPattern > 0.5 && uPattern < 1.5) {
    float n = cN(vCP * 2.4 + 3.1) * 0.72 + cN(vCP * 7.5 + 1.7) * 0.28;
    c = mix(c, uPatch, smoothstep(0.5, 0.53, n));
  } else if (uPattern > 1.5) {
    c = mix(c * 1.1, c * 0.68, smoothstep(0.28, 0.55, cW(vCP * 10.0)));
  }
  c *= (0.62 + 0.38 * along) * (0.9 + 0.2 * cH(sid * 7.3 + vCu.z * 31.0));
  diffuseColor.rgb = c;
}`,
      );
  });
  m.customProgramCacheKey = () => 'coat-card-v1';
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
  const geo = coatCardGeometry(g.attributes, regionOf, regions, MAX_COAT_CARDS, {
    seed,
    ...(Z ? { zones: Z, rest: (i) => [GR.rest[i * 3], GR.rest[i * 3 + 1], GR.rest[i * 3 + 2]] } : {}),
    restNormal: (i, out) => ((out[0] = GR.nrm[i * 3]), (out[1] = GR.nrm[i * 3 + 1]), (out[2] = GR.nrm[i * 3 + 2])),
    // (the rest frame into the part's: its rotation's columns, render/animals.js groomRest.rot)
    toLocal: (i, v) => {
      const b = GR.bone[i] * 9, x = v.x, y = v.y, z = v.z;
      v.set(R[b] * x + R[b + 1] * y + R[b + 2] * z, R[b + 3] * x + R[b + 4] * y + R[b + 5] * z, R[b + 6] * x + R[b + 7] * y + R[b + 8] * z);
    },
  });
  if (!geo.userData.cards) return (F.noCoatCards = true), false;
  attachCoatCards(F, geo, fur.skeleton, coatCardMaterial(), fur.bindMatrix, fur.parent ?? F.root);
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
  attachCoatCards(F, geo, F.skeleton, coatCardMaterial(pattern === 1 || pattern === 2 ? pattern : 0, patch));
  return true;
}

/**
 * An ape's or a monkey's cards over its coarsest sculpt (render/apes.js, render/monkeys.js: M its arrays, its bones'
 * names): none where the sculpt is bare (the face, the palms, a gorilla's chest), the sculpt's own colours (a
 * silverback's saddle). Kept on its template T (one a build).
 */
export function buildSculptCards(F, T, M, boneNames, regions) {
  if (!M) return false;
  let geo = T.coatCardGeo;
  if (!geo) {
    const src = { position: attr(M.position, 3), normal: attr(M.normal, 3), skinIndex: attr(M.skinIndex, 4), skinWeight: attr(M.skinWeight, 4), color: attr(M.color, 3) };
    geo = coatCardGeometry(src, regionsByBone(src, boneNames, regions, (i) => M.bare[i] > 0.5 || !(M.fur[i] > 0)), regions, MAX_COAT_CARDS, { vertexColour: true, flows: T.kindGroom?.flows });
    geo.userData.shared = true;
    T.coatCardGeo = geo;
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
    }
    this.stats.cards = cards;
    this.stats.creatures = creatures;
    return this.stats;
  }
}

