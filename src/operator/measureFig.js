/**
 * A figure's body measured (FEAT-514, WP-MEASURE): his body's meshes gathered for sim/measure.js, at rest in his
 * proportions. Used by the Rig's and human.html's 📏 Measure panel (rig/measurePanel.js), the assistant's body summary
 * and designBody's measurements (editor/assistantStudio.js), and the tests (test/measure.test.js, in node).
 *
 * The parts: his body, legs and hands (the shared meshes of his assets with his muscle and fat baked in: sculptLayers.js
 * bakeBody, the same bake his figure draws) and his head (his ICT head's mesh when he has one, else the assets' face), in
 * the bind pose, each vertex put where his skeleton's layout (rig.js rigLayout) takes it by its skin weights: his body at
 * rest, whatever clip he plays, the hips on the ground. A finger's bone counts as its hand's (the fingers straight, as bound).
 * The coarse meshes (his assets' 'low' set) when asked (`coarse`: the sizing's many readings), else the ones he shows.
 *
 * A figure is measured on the measuring body (`measureKit`: the operator's coarse body meshes and an ICT head), his body's
 * numbers (fig.body) on it, not on the meshes he happens to show (FEAT-514, WP-MEASURE2): those are the soldier's, the
 * seaman's (his bare feet the boots shrink-wrapped onto the skin, still carrying the boots' depths over it: taken in twice,
 * an ankle of 4 cm) or, dressed by patterns, the anatomical body under his garments, each another surface, so the Rig,
 * human.html, the assistant and node read one body the same way (`measureOn`).
 */
import { BONES, rigLayout, loadOperatorBody, OperatorFigure } from './rig.js';
import { ICT_URL, ictHeadReady, loadIctHead, parseIctHead, setIctHead } from './ictHead.js';
import { isNode, readPublicJson, readPublicBytes } from '../files/publicFiles.js';
import { bakeBody, fleshKey } from './sculptLayers.js';
import { restSurface, measureBody, measureNumbers } from '../sim/measure.js';
import { sexOf } from '../sim/bodyDesign.js';

const NAMES = BONES.map((b) => b[0]);
/** The joints a vertex may hang off for measuring (not the held weapon's, the pack's, the drone's). */
const BODY_BONES = new Set(NAMES.filter((n) => !['weapon', 'mag', 'bag', 'drone'].includes(n)));
/** The body parts of the assets (rig.js BODY_PARTS order: person, legs, face, hands). */
const PART = { body: 0, legs: 1, face: 2, hands: 3 };

/** A skeleton's bone index → the layout's joint name it counts as (a finger's: its hand's; null: none). */
export function boneNamer(skeleton = null) {
  const memo = new Map();
  return (i) => {
    if (i < NAMES.length) return BODY_BONES.has(NAMES[i]) ? NAMES[i] : null;
    if (memo.has(i)) return memo.get(i);
    let b = skeleton?.bones?.[i] ?? null, out = null;
    while (b && !out) {
      if (BODY_BONES.has(b.name)) out = b.name;
      b = b.parent?.isBone ? b.parent : null;
    }
    memo.set(i, out);
    return out;
  };
}

/**
 * A geometry's arrays for measuring, his muscle and fat baked in where it is a body's mesh (bake), on his bare skin: a
 * clothed vertex (the shirt, the trousers, the boots: userData.skinDepth, sculpt.js skinDepth) taken in along its normal
 * by its depth over the skin (as sim/bodySculpt.js anchorsOf reads the sculpt there), so the tape is on the body, not on
 * his clothes (a garment's own drape is the cloth's, not measured).
 */
function partOf(geo, B, bake, name) {
  const A = geo?.attributes;
  if (!A?.position || !A.skinIndex || !A.skinWeight || !geo.index) return null;
  let pos = A.position.array, nrm = A.normal?.array ?? null;
  if (bake && fleshKey(B) && A.aG) ({ pos, nrm } = bakeBody(geo, B, 'person'));
  const D = geo.userData?.skinDepth;
  if (D && nrm) {
    const out = new Float32Array(pos.length), [lo, hi] = SKIN_DEPTH;
    // (a normal of bytes, the shared meshes' Int8 or a float's: made unit here)
    for (let i = 0; i < pos.length / 3; i++) {
      const d = Math.max(lo, Math.min(hi, D[i] ?? 0));
      const nx = nrm[i * 3], ny = nrm[i * 3 + 1], nz = nrm[i * 3 + 2], l = Math.hypot(nx, ny, nz) || 1;
      out[i * 3] = pos[i * 3] - (nx / l) * d;
      out[i * 3 + 1] = pos[i * 3 + 1] - (ny / l) * d;
      out[i * 3 + 2] = pos[i * 3 + 2] - (nz / l) * d;
    }
    pos = out;
  }
  return { pos, si: A.skinIndex.array, sw: A.skinWeight.array, index: geo.index.array, name };
}
/** How far a clothed vertex is taken in (m): sim/bodySculpt.js anchorsOf's clamp. */
const SKIN_DEPTH = [-0.015, 0.09];

/**
 * The parts measured for a body on assets A (their 'person' set; coarse: A.lo's when there): body, legs, hands baked
 * with his layers; head: a geometry for the head (an ICT head's), else the assets' face baked too.
 */
export function measureParts(A, B, { head = null, coarse = false } = {}) {
  const S = (coarse && A?.lo?.person ? A.lo : A)?.person ?? [];
  const out = [partOf(S[PART.body], B, true, 'body'), partOf(S[PART.legs], B, true, 'legs'), partOf(S[PART.hands], B, true, 'hands'), head ? partOf(head, B, false, 'head') : partOf(S[PART.face], B, true, 'head')];
  return out.filter(Boolean);
}

/** His surface at rest and his joints for a body: { S (sim/measure.js restSurface), J (name → [x, y, z]) }. */
export function restBody(A, B, { head = null, coarse = false, skeleton = null } = {}) {
  const Lo = rigLayout(B);
  const S = restSurface(measureParts(A, B, { head, coarse }), boneNamer(skeleton), Lo.map);
  return { S, J: Lo.J };
}

/** His ICT head's geometry when he wears it (its bind positions on his skeleton), else null. */
export const headGeometry = (fig) => (fig?.ictMesh?.geometry?.attributes?.skinIndex ? fig.ictMesh.geometry : null);

/**
 * The one way a body is measured (the figure's, the assets', the assistant's, node's): body B on the meshes A (their
 * person set) with a head geometry (null: A's face) → { M (sim/measure.js measureBody: { key: { cm, in, loop | line,
 * label, kind } }), J (his joints at rest) }.
 */
export function measureOn(A, B, { head = null, coarse = false, only = null, skeleton = null } = {}) {
  const { S, J } = restBody(A, B, { head, coarse, skeleton });
  return { M: measureBody(S, J, { sex: sexOf(B), only }), J };
}

/**
 * A figure's measurements (sim/measure.js measureBody: { key: { cm, in, loop | line, label, kind } }), his body as drawn
 * (fig.body: his given body at his looks' age), on the measuring body (measureKit). body: another body (the sizing's
 * trials). null while the measuring body is being made (measureKit() asked for it: measure again once it is in).
 */
export function measureFigure(fig, opts = {}) {
  return measureFigureAt(fig, opts)?.M ?? null;
}
/**
 * The same with his joints at rest: { M, J } (the 📏 panel draws a measurement on his posed bones from them: anchorOf),
 * or null (the measuring body not in yet). (coarse: the measuring body is coarse already; kept for the callers.)
 */
export function measureFigureAt(fig, { body = undefined, only = null } = {}) {
  const K = measureKitNow();
  if (!K) {
    measureKit().catch((e) => console.warn('📏 measuring body', e));
    return null;
  }
  const B = body === undefined ? fig?.body ?? null : body;
  return measureOn(K.A, B, { head: K.head, only });
}
/**
 * The joint a point of his body at rest goes with when he moves (the nearest of his body's joints; the floor's: root):
 * the 📏 panel puts a girth's loop or a length's end on that bone as he plays a clip (bone.matrixWorld × (p − J[name])).
 */
export function anchorOf(J, p) {
  if (p[1] < 0.02) return 'root';
  let best = 'root', d = Infinity;
  for (const n of BODY_BONES) {
    const q = J[n];
    if (!q || n === 'root') continue;
    const e = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
    if (e < d) (d = e), (best = n);
  }
  return best;
}
/**
 * A measuring function for sim/measure.js solveSizing for a figure: (body, keys) → { key: cm } on the measuring body (the
 * same as his panel reads; {} while it is not in).
 */
export const figureMeasurer = (fig) => (B, keys) => measureNumbers(measureFigure(fig, { body: B, only: keys }) ?? {});
/** The same on assets alone (no figure: the assistant's, node's). */
export function assetsMeasurer(A, { head = null, coarse = false } = {}) {
  return (B, keys) => measureNumbers(measureOn(A, B, { head, coarse, only: keys }).M);
}
/** A body's measurements on assets: { key: { cm, … } }. */
export function measureAssets(A, B, { head = null, coarse = false, only = null } = {}) {
  return measureOn(A, B, { head, coarse, only }).M;
}

let KIT = null, KIT_NOW = null;
/** The measuring body if it is in ({ A, head }), else null (measureKit() makes it). */
export const measureKitNow = () => KIT_NOW;
/**
 * The measuring body, what every body is measured on (a figure's in the 📏 panel, the assistant's designBody, a script,
 * the tests): the operator's coarse body meshes (his 'low' set's body, legs, face and hands, without his kit: the same set
 * a figure's far meshes are, made once a page) and an ICT head (its own figure's, fitted to the average body) → Promise of
 * { A, head }. Once per page or process. In node (the MCP server, the tests) the meshes are built on this thread and the
 * head read from its files (files/publicFiles.js), with the canvas the figure's assets ask for stood in for while they are
 * made (as the tests do), the document put back after.
 */
export function measureKit() {
  return (KIT ??= (async () => {
    // (node: a canvas that draws nothing in place of the page's (or a test's DOM without one) while they are made)
    const stub = isNode, doc = globalThis.document;
    if (stub) {
      const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
      globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
    }
    try {
      // (his body alone: the kit (armour, helmet, carbine) is never measured; the 'low' body a page's figures share)
      const A = await loadOperatorBody({ lod: 'low', sync: isNode, distant: false, kit: [] });
      if (!ictHeadReady()) {
        if (isNode) {
          const [m, b] = await Promise.all([readPublicJson(ICT_URL + 'head.json'), readPublicBytes(ICT_URL + 'head.bin')]);
          setIctHead(parseIctHead(m, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)));
        } else await loadIctHead();
      }
      const fig = new OperatorFigure(A, { zones: false, loadout: 'unarmed' });
      await fig.setHeadModel('ict');
      return (KIT_NOW = { A, head: headGeometry(fig) });
    } finally {
      if (stub) doc === undefined ? delete globalThis.document : (globalThis.document = doc);
    }
  })().catch((e) => {
    KIT = null;
    throw e;
  }));
}
