import * as THREE from 'three';
import { LIVE } from '../render/quality.js';
import { hairCardMaterial, cardMsaa } from './hairCardMaterial.js';
import { bodyHairCardArrays, bodyHairColour, bodyHairKey, cardBudget, keptIndex, maxBudget, CARD_RULES_BH } from './bodyHairCards.js';
import { skinCover, skinCovered } from './clothFigure.js';

/**
 * A figure's short body hair as cards (WP-BODYHAIR, FEAT-379 round 246; docs/engine/people/body.md "Body hair as cards"): the
 * mesh of operator/bodyHairCards.js's arrays on his body, shown at the close rung only. One skinned mesh under his person group,
 * bound to his skeleton as his body is (the hair's shells' way: operator/hairGroom.js), in the hair cards' own material
 * (operator/hairCardMaterial.js hairCardMaterial: the material library's organic, patched; on WebGPU its port, tslLook.js
 * hairCardNode: no material of its own). Built the first time he is close (his body's geometry, his body hair's amounts and
 * his hair's colour the key: built again when his sculpt, growth, age or hair colour changes), then each frame only:
 *  - **shown** at the close rung (operator/rig.js ladderStep's rung), on his detailed body, within cards.near m of the camera,
 *    with no outfit painted on his body (operator/garment.js uGOn: its sleeves and breeches are his skin's own triangles);
 *    hidden (no draw) otherwise;
 *  - **how many**: the tier's budget (cards.budget by render/quality.js figureLadder.hairCards), a prefix of the cards, less
 *    those whose roots his garments by patterns cover (operator/clothFigure.js skinCover, skinCovered): the index rebuilt only
 *    when the budget or what covers him changes;
 *  - **wet** as his skin is (his body weather's wettest region, uWx: clumped darker and glossier, the hair cards' own wet).
 *
 *   stepBodyHair(fig, close, d)   → the mesh's state this frame (operator/rig.js ladderStep: close his rung is CLOSE, d m to the camera)
 *   bodyHairStats(fig)            → { cards (drawn now), built (cards made), shown }
 *   disposeBodyHair(fig)          → his cards freed
 */
const IDENT = new THREE.Matrix4();

/** His body's mesh as drawn now (the bare or the clothed one: the sculpt mode swaps its geometry). */
const bodyMeshOf = (fig) => fig.lod?.find(([, k, i]) => k === 'person' && i === 0)?.[0] ?? null;
const arr = (v) => (v == null ? null : v.toArray ? v.toArray() : Array.from(v));

/** (stepBodyHair's) the cards made again for his body's geometry, amounts and colour. */
function build(fig, S, bodyM, BH, BH2, root, key) {
  const g0 = bodyM.geometry, at = (k) => g0.getAttribute(k)?.array ?? null;
  const I = g0.index?.array ?? Uint32Array.from({ length: g0.getAttribute('position').count }, (_, i) => i);
  const r = bodyHairCardArrays({ P: at('position'), N: at('normal'), G: at('aG'), I, id: at('aId'), UV: at('aUV'), SI: at('skinIndex'), SW: at('skinWeight') }, { BH, BH2, root, max: maxBudget() });
  S.geo = g0;
  S.key = key;
  S.R = r;
  S.drawn = null;
  if (S.mesh) S.mesh.geometry.dispose();
  if (!r) {
    if (S.mesh) S.mesh.visible = false;
    return;
  }
  const g = new THREE.BufferGeometry();
  for (const [k, [a, w, nz]] of Object.entries(r.attrs)) g.setAttribute(k, new THREE.BufferAttribute(a, w, nz));
  g.setIndex(new THREE.BufferAttribute(r.index.slice(0, 0), 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.4);
  if (!S.mesh) {
    const mat = (S.mat ??= hairCardMaterial());
    const m = new THREE.SkinnedMesh(g, mat);
    m.frustumCulled = false;
    // (no shadow: hairs a fraction of a millimetre wide cast none worth a pass)
    m.castShadow = false;
    m.receiveShadow = true;
    m.userData.hair = 'bodyCards';
    const U = mat.userData.hair;
    m.onBeforeRender = (rr) => cardMsaa(U, rr);
    S.mesh = m;
  } else S.mesh.geometry = g;
  if (S.mesh.parent !== bodyM.parent) bodyM.parent.add(S.mesh);
  S.mesh.bind(bodyM.isSkinnedMesh ? bodyM.skeleton : fig.skel, bodyM.isSkinnedMesh ? bodyM.bindMatrix : IDENT);
}

/**
 * His body hair's cards this frame (operator/rig.js ladderStep): close (his rung is CLOSE), d (m from the camera to his head;
 * 0 where there is no view). → fig.bodyHairCards (or null where none are shown and none were made).
 */
export function stepBodyHair(fig, close, d = 0) {
  let S = fig.bodyHairCards ?? null;
  const C = CARD_RULES_BH, U = fig.mat?.userData;
  const n = close && fig.detail !== false && d < C.near ? cardBudget(LIVE.figureLadder?.hairCards ?? 0) : 0;
  const bodyM = bodyMeshOf(fig);
  const painted = (U?.garment?.uGOn?.value?.[0] ?? 0) > 0.5;
  const BH = arr(U?.uBH?.value), BH2 = arr(U?.uBH2?.value);
  if (!n || !bodyM?.parent || !bodyM.visible || painted || !BH || !BH2 || !(BH[0] + BH[1] + BH[2] + BH[3] + BH2[0] > 0)) {
    if (S?.mesh) S.mesh.visible = false;
    return S;
  }
  const root = bodyHairColour(arr(U?.garment?.uHair?.value));
  const key = bodyHairKey(BH, BH2, root);
  if (!S) S = fig.bodyHairCards = { mesh: null, mat: null, geo: null, key: null, R: null, drawn: null };
  if (S.geo !== bodyM.geometry || S.key !== key) build(fig, S, bodyM, BH, BH2, root, key);
  if (!S.R || !S.mesh) return S;
  // (the prefix the tier's budget draws, less what his garments by patterns cover: the index again only when either changes)
  const cover = skinCover(fig);
  const ck = n + '|' + (cover ? JSON.stringify(cover) : '');
  if (S.drawn !== ck) {
    const idx = keptIndex(S.R.index, S.R.roots, S.R.userData.perCard, n, cover ? (rg, t, y) => skinCovered(cover, rg, t, y) : null);
    S.mesh.geometry.setIndex(new THREE.BufferAttribute(idx, 1));
    S.drawn = ck;
    S.count = idx.length / S.R.userData.perCard;
  }
  S.mesh.visible = S.count > 0;
  if (S.mesh.parent !== bodyM.parent) bodyM.parent.add(S.mesh);
  // (wet as his skin: the wettest region of his body weather, its sweat a little less; uWx: wet, mud, snow, sweat a region)
  const W = U?.uWx?.value, H = S.mat?.userData?.hair;
  if (W && H) {
    let wet = 0;
    for (let i = 0; i + 3 < W.length; i += 4) wet = Math.max(wet, W[i], W[i + 3] * 0.8);
    H.uFurWx.value.set(Math.min(1, wet), 0);
  }
  return S;
}

/** What is drawn now: { cards (drawn), built (made), shown }. */
export function bodyHairStats(fig) {
  const S = fig?.bodyHairCards;
  return { cards: S?.mesh?.visible ? S.count ?? 0 : 0, built: S?.R?.userData.cards ?? 0, shown: !!S?.mesh?.visible };
}

/** His body hair's cards freed (his figure disposed). */
export function disposeBodyHair(fig) {
  const S = fig?.bodyHairCards;
  if (!S) return;
  S.mesh?.parent?.remove(S.mesh);
  S.mesh?.geometry.dispose();
  S.mat?.dispose();
  fig.bodyHairCards = null;
}
