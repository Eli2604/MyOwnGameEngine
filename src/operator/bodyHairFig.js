import * as THREE from 'three';
import { LIVE } from '../render/quality.js';
import { hairCardMaterial, cardMsaa, HAIR_ORDER } from './hairCardMaterial.js';
import { bodyHairCardArrays, bodyHairColour, bodyHairKey, cardBudget, keptIndex, maxBudget, groupWet, CARD_RULES_BH } from './bodyHairCards.js';
import { skinCover, skinCovered } from './clothFigure.js';
import { bodyHairChartOn, chartDensityOf, disposeBodyHairChart } from './bodyHairMaskFig.js';
import { FurSpring } from '../render/furShade.js';
import { dqSkinMaterial } from './dqSkin.js';
import { cardsShown } from '../sim/crowdHair.js';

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
 *  - **wet** as his skin is: (WP-HAIRCOLD, FEAT-421) each card as its own part of him (uBhWet: the trunk's, arms', legs' and hands'
 *    wettest region of his body weather, uWx, its sweat × 0.8; bodyHairCards.js groupWet), clumped darker and glossier (the hair
 *    cards' own wet); before, all of them as his wettest region.
 *  - (WP-HAIRCOLD) **raised in the cold**: his goose bumps (his material's uSkM.w: operator/rig.js applyLadder, his chill or fear,
 *    0 past the near rung) into uBhUp (x; y the lift at full chill, cards.coldTilt − cards.tilt): each hair turned about its root
 *    off the skin by y × max(0, x − its own wet) (operator/hairCardMaterial.js; render/tslLook.js hairCardNode).
 *  - (WP-HAIRWIND) **blown** by the wind at him (his windLocal, else the view's FUR_WIND: the scenes' weather, human.html's
 *    Wind) and his motion: their own spring (render/furShade.js FurSpring, as his head hair's) in his frame into the cards'
 *    uFlow, bending each by its length × cards.wind (its aCard.w: operator/bodyHairCards.js; hairCardMaterial.js); still air
 *    and still him: no bend.
 *  - (WP-HAIRZONE4, FEAT-420) **his body hair's chart** bound first, every frame at every rung (operator/bodyHairMaskFig.js
 *    bodyHairChartOn: the shared default, or his own when his body zones are painted; the paint reads it at every distance); the
 *    cards rooted, lengthened and turned by it when it is his own (operator/bodyHairMask.js chartDensity), built again when it changes.
 *
 *  - **his hands' too** (WP-HANDBACKS, round 271): the backs of his hands and fingers' first segments, a mesh of their own on
 *    his hands' mesh (its geometry and skeleton: his digit bones at the close rung, so they bend with his fingers), at most the share
 *    cards.hands of the budget, his body's the rest; built again when his hands' geometry changes (shaped, attached to the digit bones, a pose baked).
 *
 *   stepBodyHair(fig, close, d)   → the meshes' state this frame (operator/rig.js ladderStep: close his rung is CLOSE, d m to the camera)
 *   bodyHairFlow(fig, S, H, dt?)  (WP-HAIRWIND) the wind and his motion into his cards' uFlow (each frame from stepBodyHair)
 *   bodyHairWeather(H, W, chill)  (WP-HAIRCOLD) the cards' wet by group (uBhWet) and lift in the cold (uBhUp); each frame from stepBodyHair
 *   coldLift()                    (WP-HAIRCOLD) the lift at full chill (rad)
 *   bodyHairStats(fig)            → { cards (drawn now), built (cards made), shown, hands (drawn on his hands) }
 *   disposeBodyHair(fig)          → his cards freed
 */
const IDENT = new THREE.Matrix4();
/** (a short hash of his chart's key: the cards' key stays short) */
const hashKey = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
};

/** His body's mesh as drawn now (the bare or the clothed one: the sculpt mode swaps its geometry). */
const bodyMeshOf = (fig) => fig.lod?.find(([, k, i]) => k === 'person' && i === 0)?.[0] ?? null;
/** (WP-HANDBACKS) His hands' mesh as drawn now (the bare hands', shaped for his hands, on his digit bones at the close rung: operator/figureDetail.js). */
const handsMeshOf = (fig) => fig.lod?.find(([, k, i]) => k === 'person' && i === 3)?.[0] ?? null;
const arr = (v) => (v == null ? null : v.toArray ? v.toArray() : Array.from(v));
/** (a part's state: its mesh, the geometry and key it was built from, its arrays, what is drawn) */
const part = () => ({ mesh: null, geo: null, key: null, R: null, drawn: null, count: 0, skel: null });

/** (stepBodyHair's) a part's cards made again for its source mesh's geometry (srcM), the amounts and colour; max the most cards; density his painted chart's (or null: the formulas). */
function build(fig, S, P, srcM, BH, BH2, root, key, max, seed, density = null) {
  const g0 = srcM.geometry, at = (k) => g0.getAttribute(k)?.array ?? null;
  const I = g0.index?.array ?? Uint32Array.from({ length: g0.getAttribute('position').count }, (_, i) => i);
  const r = max > 0 ? bodyHairCardArrays({ P: at('position'), N: at('normal'), G: at('aG'), I, id: at('aId'), UV: at('aUV'), SI: at('skinIndex'), SW: at('skinWeight') }, { BH, BH2, root, max, seed, density }) : null;
  P.geo = g0;
  P.key = key;
  P.R = r;
  P.drawn = null;
  P.skel = null;
  if (P.mesh) P.mesh.geometry.dispose();
  if (!r) {
    if (P.mesh) P.mesh.visible = false;
    return;
  }
  const g = new THREE.BufferGeometry();
  for (const [k, [a, w, nz]] of Object.entries(r.attrs)) g.setAttribute(k, new THREE.BufferAttribute(a, w, nz));
  g.setIndex(new THREE.BufferAttribute(r.index.slice(0, 0), 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.4);
  if (!P.mesh) {
    // (one material for his body's and his hands' cards: the hair cards' own; skinned as his skin is, FEAT-494: operator/dqSkin.js)
    const mat = (S.mat ??= dqSkinMaterial(hairCardMaterial()));
    const m = new THREE.SkinnedMesh(g, mat);
    m.frustumCulled = false;
    // (no shadow: hairs a fraction of a millimetre wide cast none worth a pass)
    m.castShadow = false;
    m.receiveShadow = true;
    m.userData.hair = 'bodyCards';
    const U = mat.userData.hair;
    m.onBeforeRender = (rr) => cardMsaa(U, rr);
    // (WP-SCALPHAIR2: after the skin it blends over where no TAA averages it: hairCardMaterial.js cardMsaa, edgeDraw)
    m.renderOrder = HAIR_ORDER.cards;
    P.mesh = m;
  } else P.mesh.geometry = g;
}
/** (stepBodyHair's) a part shown: under its source's parent, bound to its skeleton (again when that changes), the first n of its cards less those covered. */
function show(fig, P, srcM, n, cover) {
  if (!P.R || !P.mesh) return;
  if (P.mesh.parent !== srcM.parent) srcM.parent.add(P.mesh);
  // (his hands' mesh is on his digit bones' skeleton at the close rung, his own past it: figureDetail.js attach, detach)
  const skel = srcM.isSkinnedMesh ? srcM.skeleton : fig.skel;
  if (P.skel !== skel) {
    P.mesh.bind(skel, srcM.isSkinnedMesh ? srcM.bindMatrix : IDENT);
    P.skel = skel;
  }
  // (the prefix the tier's budget draws, less what his garments by patterns cover: the index again only when either changes)
  const ck = n + '|' + (cover ? JSON.stringify(cover) : '');
  if (P.drawn !== ck) {
    const idx = keptIndex(P.R.index, P.R.roots, P.R.userData.perCard, n, cover ? (rg, t, y) => skinCovered(cover, rg, t, y) : null);
    P.mesh.geometry.setIndex(new THREE.BufferAttribute(idx, 1));
    P.drawn = ck;
    P.count = idx.length / P.R.userData.perCard;
  }
  P.mesh.visible = P.count > 0;
}
const hide = (P) => {
  if (P?.mesh) P.mesh.visible = false;
};

/**
 * His body hair's cards this frame (operator/rig.js ladderStep): close (his rung is CLOSE), d (m from the camera to his head;
 * 0 where there is no view). → fig.bodyHairCards (or null where none are shown and none were made).
 */
export function stepBodyHair(fig, close, d = 0) {
  // (WP-HAIRZONE4: his body hair's chart on his material, whatever his rung: the paint reads it at every distance)
  const chart = bodyHairChartOn(fig, d);
  let S = fig.bodyHairCards ?? null;
  const C = CARD_RULES_BH, U = fig.mat?.userData;
  const n = close && fig.detail !== false && d < C.near ? cardBudget(LIVE.figureLadder?.hairCards ?? 0) : 0;
  const bodyM = bodyMeshOf(fig);
  const painted = (U?.garment?.uGOn?.value?.[0] ?? 0) > 0.5;
  const BH = arr(U?.uBH?.value), BH2 = arr(U?.uBH2?.value);
  if (!n || !bodyM?.parent || !bodyM.visible || painted || !BH || !BH2 || !(BH[0] + BH[1] + BH[2] + BH[3] + BH2[0] > 0)) {
    hide(S?.body);
    hide(S?.hands);
    return S;
  }
  const root = bodyHairColour(arr(U?.garment?.uHair?.value));
  // (his painted chart's key too: the cards built again when his body zones change)
  // (WP-CROWDHAIR: a crowd person's cards rooted by his chart only at the cards class within the tier's cardsNear; else the formulas')
  const byChart = cardsShown(fig.looks?.crowdHair ?? null, d, LIVE.crowdHair);
  const key = bodyHairKey(BH, BH2, root) + (byChart && chart?.key ? '|' + chart.key.length + ':' + hashKey(chart.key) : '');
  const density = byChart ? chartDensityOf(fig, BH, BH2) : null;
  if (!S) S = fig.bodyHairCards = { mat: null, body: part(), hands: part() };
  // (WP-HANDBACKS: his hands' cards first, their own mesh on his hands' mesh, at most the share cards.hands of the budget;
  // his body's the rest of it)
  const hs = Math.max(0, Math.min(1, C.hands ?? 0));
  const handsM = handsMeshOf(fig);
  const nHands = Math.round(n * hs);
  if (handsM?.parent && handsM.visible && nHands > 0 && BH[0] > 0) {
    if (S.hands.geo !== handsM.geometry || S.hands.key !== key) build(fig, S, S.hands, handsM, BH, BH2, root, key, Math.round(maxBudget() * hs), C.seed + 1, density);
    show(fig, S.hands, handsM, nHands, null);
  } else hide(S.hands);
  const onHands = S.hands.mesh?.visible ? S.hands.count : 0;
  if (S.body.geo !== bodyM.geometry || S.body.key !== key) build(fig, S, S.body, bodyM, BH, BH2, root, key, maxBudget(), C.seed, density);
  show(fig, S.body, bodyM, Math.max(0, n - onHands), skinCover(fig));
  // (WP-HAIRCOLD: wet as his skin, each card its own part of him (uWx: wet, mud, snow, sweat a region; the four groups' wettest,
  // its sweat a little less), not all as his wettest region; raised by his goose bumps less that wet)
  const H = S.mat?.userData?.hair;
  if (H) bodyHairWeather(H, U?.uWx?.value ?? null, fig.goose ?? U?.uSkM?.value?.[3] ?? 0);
  if (H?.uFlow) bodyHairFlow(fig, S, H);
  return S;
}

/** (WP-HAIRCOLD) How far a hair is lifted about its root at full chill (rad): cards.coldTilt − cards.tilt, none below. */
export const coldLift = (C = CARD_RULES_BH) => Math.max(0, (C.coldTilt ?? C.tilt) - C.tilt);
/**
 * (WP-HAIRCOLD, FEAT-421) His body hair's cards' weather: H their material's uniforms, W his uWx (or null: dry), chill his goose
 * bumps 0..1 (uSkM.w). uFurWx's wet 0 (the cards' own group's wet in uBhWet instead), uBhUp (the chill, the lift at full chill).
 */
export function bodyHairWeather(H, W, chill = 0) {
  if (!H) return H;
  const g = groupWet(W);
  if (H.uFurWx) H.uFurWx.value.set(0, 0);
  H.uBhWet?.value.set(g[0], g[1], g[2], g[3]);
  H.uBhUp?.value.set(Math.max(0, Math.min(1, +chill || 0)), coldLift());
  return H;
}

const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
/**
 * (WP-HAIRWIND) The wind and his motion on his body hair's cards: their spring (FurSpring) in his frame into H.uFlow (his cards'
 * material's uniforms); S his cards' state (the spring kept on it); dt the step (s; default the time since the last call).
 */
export function bodyHairFlow(fig, S, H, dt = null) {
  const g = fig?.group;
  if (!g || !H?.uFlow) return null;
  const now = (globalThis.performance?.now?.() ?? Date.now()) / 1000;
  if (dt == null) dt = S.flowT != null ? Math.min(0.1, Math.max(0, now - S.flowT)) : 0;
  S.flowT = now;
  const sp = (S.spring ??= new FurSpring());
  g.getWorldPosition(_p);
  g.getWorldQuaternion(_q).invert();
  const k = g.getWorldScale(_s).x || 1;
  const o = sp.update(_p.divideScalar(k), dt, _q, fig.windLocal ?? null);
  H.uFlow.value.copy(o);
  if (H.uTime) H.uTime.value = sp.t;
  return H.uFlow.value;
}

/** What is drawn now: { cards (drawn), built (made), shown, hands (of them on his hands: drawn) }. */
export function bodyHairStats(fig) {
  const S = fig?.bodyHairCards;
  const drawn = (P) => (P?.mesh?.visible ? P.count ?? 0 : 0), made = (P) => P?.R?.userData.cards ?? 0;
  return { cards: drawn(S?.body) + drawn(S?.hands), built: made(S?.body) + made(S?.hands), shown: !!(S?.body?.mesh?.visible || S?.hands?.mesh?.visible), hands: drawn(S?.hands) };
}

/** His body hair's cards freed (his figure disposed), and his own chart (WP-HAIRZONE4). */
export function disposeBodyHair(fig) {
  disposeBodyHairChart(fig);
  const S = fig?.bodyHairCards;
  if (!S) return;
  for (const P of [S.body, S.hands]) {
    P?.mesh?.parent?.remove(P.mesh);
    P?.mesh?.geometry.dispose();
  }
  S.mat?.dispose();
  fig.bodyHairCards = null;
}
