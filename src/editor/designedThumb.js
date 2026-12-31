/**
 * The pictures of the objects made by their design with no model file (FEAT-270, FEAT-303, WP-DESIGNTHUMBS): the picture
 * page (tools/objectThumbs.html, editor/objectThumb.js drawObject) and the Open dialog's live pictures build each from its
 * entry as human.html builds it, framed so the whole thing shows:
 *  - a head preset (anatomy/heads/<id>, objects/headPreset.js): the figure with that head (looks.face.head), his sex's
 *    body, sex and hair (src/files/rules/humanHeads.json male, female), his head and shoulders framed from the front;
 *  - the ICT head (anatomy/heads/ict-face): the figure with the one size fits all head, framed so;
 *  - a teeth set (anatomy/teeth/<id>, people/body/teethSet.js): the figure with it (looks.face.teeth), his jaw open and his lips
 *    parted off the teeth, the mouth framed close from the front on its own bounds (the ICT head's lip landmarks as posed);
 *  - a tongue set (anatomy/tongues/<id>, people/body/tongueSet.js): the figure with it (looks.face.tongue), the tongue out, the
 *    mouth framed so (as &tongueSet=<id>&jaw=…&tongue=0,…);
 *  - an outfit (kit/outfits/<id>, people/kit/outfits.js): the bare figure dressed in it for the rules' seed (as human.html's
 *    &outfit=<id>: ui/humanLabUx.js outfitFor), only its garments (plan.garments: outfitDress's), the whole figure framed;
 *  - the figure (creatures/humans/human): his bare body in the plain dress, the whole figure framed;
 *  - the water wheel (props/water/water-wheel): the wheel as render/waterworks.js draws it (models/wheelDrawn.js
 *    wheelShapes from its parameters' defaults and its entry's wheel block) with its axle;
 *  - the frigate's cabin light (ships/parts/frigate-cabin-light): the great cabin's gallery lights (render/frigateHull.js),
 *    lit as at night.
 * Every figure (WP-DESIGNTHUMBS2, the lead's bake): his arms down at his sides (rules arms 'rest': the boxer's guard of an
 * unarmed man put a fist before a head's or a mouth's frame), his face held still and neutral (rules face: the eyes open, no
 * blink caught), pictured once dressed as he will be drawn (operator/clothFigure.js dressedNow: his garments' drapes in and his
 * bare body under them; before, a figure with no garment by pattern, or whose garments were still coming, wore the soldier's
 * painted camouflage). With no outfit (a head, teeth, a tongue, the figure) he wears the rules' plain dress (a neutral top
 * and shorts: garments by patterns, so his bare body is drawn, not the camouflage).
 * WP-DESIGNTHUMBS3 (the lead's bake after it: the heads, teeth and tongues still wore the camouflage top, the knight camouflage
 * legs and none of his garments): the settle loop pictured him when its time ran out, his bare body or his drapes (both made in
 * workers on a fresh page) not in, so his old painted clothes. Now the bare body is awaited before he is built, his cloth drawn
 * at the rules' rung (designed.cloth.tier: the drape as baked, never the painted or far mode: dressForPicture), his painted
 * clothes off, and a figure not dressed by the end fails (no camouflage picture kept). An outfit with no garments of its own (the
 * civilian, the climber, the rescuer, the jet pilot, the reveller: their clothes chosen elsewhere) wears the plain dress.
 * WP-DESIGNTHUMBS4 (the lead's bakes: the first batch of a run, 24 figures, all "not dressed in 60 s", no garment, no bare body;
 * the second page load's fine): the 60 s ran from before his assets and his bare body were loaded, so on a fresh page (nothing
 * kept in this browser yet: his skin, his drapes, the ICT head at rest, the hair, the cloth's looks all worked out afresh, in
 * workers and on the page) his loads took his whole time and his drapes were asked for in the last frame; and a figure given
 * up left its drape job queued in the workers ahead of the next one's. Now two clocks: his loads (assets, bare body, his head,
 * teeth or tongue set) within designed.settle.loadSec, then his dressing within maxSec from his build (settleVerdict), his
 * drapes awaited by the loop like the rest; a figure that still fails says which phase and what was pending (waitState).
 * "Dressed" for a figure with no outfit of its own (a head, teeth, a tongue, the figure): his plain dress's garments drawn.
 * The numbers: src/files/rules/objectThumbs.json designed.
 *
 *   designedPlan(entry)              → what to build for it (pure): { kind: 'figure', frame, looks (looks.cloth: the plain
 *                                      dress, none under an outfit), body, outfit ({ id: 'bare' } or the outfit's id),
 *                                      garments (an outfit's templates, else null), arms, pose (the face held), preset,
 *                                      teeth, tongue } | { kind: 'wheel', m, axle, centre } | { kind: 'cabinLight', panes,
 *                                      lit, glow, opaque } | null (not one of these: its layout's shapes, objectThumb.js
 *                                      designedModel)
 *   outfitGarments(entry, seed)      → the garments' templates an outfit wears for a seed (people/kit/outfits.js outfitDress)
 *   dressForPicture(fig, D, paintedOn) his clothes made ready for the picture: his detail meshes, his cloth at the rules' rung
 *                                      (designed.cloth.tier), his bare body under it, his painted clothes off → pictureCloth
 *   pictureCloth(fig)                → { garments, mode, bare, painted, drawn, ok }: what his picture would show (ok: no
 *                                      garments to wear, or they are drawn at the near rung on his bare body, nothing painted)
 *   settleVerdict(s, S)              → { settled, stop: 'ready' | 'timeout' | null }: the settle's verdict at a frame (pure)
 *   waitState(fig, o)                → what a figure is still waiting on (his clothes, drapes, bare body, head, hair, the
 *                                      workers, the sculpt), for a failed picture's message (pure on what it is given)
 *   designedBuildable(entry)         is it built by the picture page (a plan, an animal head, its layout's shapes, or its
 *                                      layout's placed library objects at its parameters' defaults: the drone camp)? (pure)
 *   frameRules(frame)                the framing rules for a plan's frame (the top level's with the frame's over them) (pure)
 *   regionBox(at, half)              → { min, max } round a point (pure)
 *   grownBox(box, pad)               → the box grown by pad m all round (pure)
 *   pointsBox(points), unionBox(a, b) → the box round points; round two boxes (pure)
 *   headShouldersBox(head, shoulders, pad) → the head's region box with his shoulders' joints in it, grown by pad (pure)
 *   mouthBox(points, head, F)        → the mouth's frame box from its landmarks' points (null: none, or further than F.near
 *                                      from the head joint: the head joint's offset then) (pure)
 *   mouthAt(head, quat, at)          → the mouth's point: the head joint plus at in the head's frame (pure; quat [x, y, z, w])
 *   wheelPlanShapes(entry)           → the wheel's shapes (models/wheelDrawn.js wheelShapes) and its axle's (pure)
 *   cabinLightPanes(R)               → the gallery lights' boxes: [{ size, pos, look }] (pure)
 *   designedScene(entry, plan, o)    → Promise of { group, box, rules, dispose() }: what the stage pictures (a browser)
 */
import * as THREE from 'three';
import RULES from '../files/rules/objectThumbs.json' with { type: 'json' };
import HEADS from '../files/rules/humanHeads.json' with { type: 'json' };
import { designedShapes, composedParts } from './objectThumb.js';
import { wheelShapes } from '../models/wheelDrawn.js';
import { dressFor, outfitDress } from '../people/kit/outfits.js';

export const DESIGNED = RULES.designed;

const MODEL_EXT = /\.(glb|gltf|obj|fbx|ply|stl)$/i;
// (a figure in the plain dress, arms down, his face held neutral; an outfit's plan takes the dress off and names its garments)
const figure = (D, frame, extra = {}) => ({
  kind: 'figure', frame, body: null, outfit: { id: 'bare' }, garments: null, arms: D.arms ?? 'rest', preset: null, teeth: null, tongue: null,
  ...extra,
  looks: { ...D.looks, ...(D.plain ? { cloth: structuredClone(D.plain) } : {}), ...(extra.looks ?? {}) },
  pose: { ...(D.face ?? {}), ...(extra.pose ?? {}) },
});

/** What the picture page builds for an entry made by its design (see the head of this file), or null. */
export function designedPlan(E, D = DESIGNED) {
  const from = E?.design?.from;
  if (!from) return null;
  if (from === 'headPreset' && E.headPreset) {
    const H = HEADS.heads[E.headPreset.woman ? 'female' : 'male'];
    return figure(D, 'head', { preset: E.id, body: H.body ?? null, looks: { face: { head: E.id }, sex: H.sex, hair: H.hair ?? D.looks.hair } });
  }
  if (from === 'ictHead') return figure(D, 'head');
  if (from === 'teethSet' && E.teethSet) return figure(D, 'mouth', { teeth: E.id, pose: D.mouth.teeth, looks: { face: { teeth: E.id } } });
  if (from === 'tongueSet' && E.tongueSet) return figure(D, 'tongue', { tongue: E.id, pose: D.mouth.tongue, looks: { face: { tongue: E.id } } });
  if (from === 'outfit' && E.outfit) {
    // (only the outfit's own garments: no plain dress under it (his looks' clothes would win over the outfit's), no soldier's;
    // an outfit with none of its own: the plain dress, else his old painted clothes (the camouflage) were all he wore)
    const P = figure(D, 'whole', { outfit: E.id, seed: D.seed, garments: outfitGarments(E, D.seed) });
    if (P.garments.length) delete P.looks.cloth;
    return P;
  }
  if (from === 'figure') return figure(D, 'whole');
  if (E.wheel && E.params?.radius) {
    const { shapes, axle, centre } = wheelPlanShapes(E, D);
    return { kind: 'wheel', shapes, axle, centre, looks: E.wheel.looks, segments: E.wheel.segments?.[0] ?? 40 };
  }
  if (E.id === 'ships/parts/frigate-cabin-light') return { kind: 'cabinLight', panes: cabinLightPanes(D.cabinLight), lit: D.cabinLight.lit, opaque: !!D.cabinLight.opaque };
  return null;
}

/** The garments' templates an outfit wears for a seed (people/kit/outfits.js dressFor, outfitDress: what setOutfit puts on him); [] when it is not read. */
export function outfitGarments(E, seed = DESIGNED.seed) {
  try {
    return (outfitDress(dressFor(E.id, seed)).cloth?.g ?? []).map((g) => g.t);
  } catch {
    return [];
  }
}

/**
 * His clothes made ready for the picture (WP-DESIGNTHUMBS3; game behaviour untouched: only this figure's own settings): his
 * detail meshes (not the far ones), his garments at the rules' rung of the cloth ladder (designed.cloth.tier: 0 the drape as
 * baked, the near rung; operator/clothFigure.js ClothRig.tier), his bare body under them once it is in (ClothRig.bareOn), his
 * outfit's painted clothes off (paintedOn: operator/clothFigure.js's, the uniform uGOn), his cloth's mode settled at once.
 * → pictureCloth(fig).
 */
export function dressForPicture(fig, D = DESIGNED, paintedOn = null) {
  if (!fig) return pictureCloth(fig);
  fig.autoDetail = false;
  if (fig.detail === false) fig.setDetail?.(true);
  const C = fig.cloth;
  if (!C?.cloth) return pictureCloth(fig);
  C.tier = D.cloth?.tier ?? 0;
  C.force = null;
  if (C.items.length && !C.bare && !C.dressing) C.bareOn();
  if (C.bare) paintedOn?.(fig, false);
  C.mode = null;
  C.update(0);
  return pictureCloth(fig);
}

/** What his picture would show of his clothes: { garments, mode, bare, painted (his outfit's painted clothes on), drawn (a garment's mesh shown), ok }. (pure on the figure) */
export function pictureCloth(fig) {
  const C = fig?.cloth;
  const painted = (fig?.mat?.userData?.garment?.uGOn?.value?.[0] ?? 0) > 0.5;
  if (!C?.cloth) return { garments: 0, mode: null, bare: false, painted, drawn: false, ok: true };
  const drawn = C.items.some((it) => it.mesh?.visible || it.liveMesh?.visible);
  const near = C.mode === 'baked' || C.mode === 'live';
  return { garments: C.items.length, mode: C.mode, bare: !!C.bare, painted, drawn, ok: C.items.length > 0 && !!C.bare && near && drawn && !painted };
}

/**
 * The settle's verdict at frame k (WP-DESIGNTHUMBS4): s { k, ms (since he was built, not since his loads began), inNow (his
 * head, hair and clothes in this frame), settled (the frame they first were, or null) }; S the rules' settle. In from minFrames
 * on: settled; afterFrames more: 'ready'; past maxSec: 'timeout'. (pure)
 */
export function settleVerdict({ k, ms, inNow, settled = null }, S = DESIGNED.settle) {
  const at = settled ?? (inNow && k >= S.minFrames ? k : null);
  const stop = at != null && k - at >= S.afterFrames ? 'ready' : ms > S.maxSec * 1000 ? 'timeout' : null;
  return { settled: at, stop };
}

/**
 * What a figure is still waiting on (a failed picture's message, WP-DESIGNTHUMBS4): his clothes (pictureCloth), whether his
 * drapes are still asked for (waitDrape) or being made (drapes: how many the page waits on), his bare body (anat), his head
 * (the ICT head in, not its far rung), the hair, the page's workers and the sculpt's parts still out; o: the page's own
 * (drapesPending, anatReady, hairPending, workers, sculptStatus: functions or values) and the phases' times (ms). (pure on
 * what it is given)
 */
export function waitState(fig, o = {}) {
  const call = (f) => {
    try {
      return typeof f === 'function' ? f() : f ?? null;
    } catch {
      return null;
    }
  };
  const sc = call(o.sculptStatus);
  return {
    phase: o.phase ?? null,
    loadMs: o.loadMs != null ? Math.round(o.loadMs) : null,
    dressMs: o.dressMs != null ? Math.round(o.dressMs) : null,
    cloth: pictureCloth(fig),
    waitDrape: !!fig?.cloth?.waitDrape,
    drapes: call(o.drapesPending),
    anat: call(o.anatReady),
    head: !!fig?.ictOn && !fig?.ictMesh?.geometry?.userData?.ictFar,
    hair: call(o.hairPending),
    workers: call(o.workers),
    sculpt: sc ? (sc.pending ?? []).length : null,
  };
}

/**
 * Is it built by the picture page: a plan of its own, an animal head (objectThumb.js animalHeadModel), its layout's shapes
 * (a water prop) or its layout's placed library objects at its parameters' defaults (a layout with parameters that lays
 * other objects, as the world lays it: the drone camp's HESCO ring, tents, pads, mast; objectThumb.js composedParts,
 * drawObject's composedModel; WP-PARKS3)? A model file: not made by its design.
 */
export function designedBuildable(E) {
  if (!E?.design?.from) return false;
  return !!designedPlan(E) || !!E.animalHead || designedShapes(E).length > 0 || composedParts(E).length > 0;
}

/** The framing rules for a plan's frame: the top level's (objectThumb.js thumbFrame) with the frame's own over them. */
export function frameRules(frame, rules = RULES) {
  const F = rules.designed?.frames?.[frame] ?? {};
  const { pad, at, half, shoulders, landmarks, shift, near, ...over } = F;
  return { ...rules, ...over };
}

/** A box of half sizes half round a point. */
export const regionBox = (at, half) => ({ min: at.map((v, k) => v - half[k]), max: at.map((v, k) => v + half[k]) });

/** The box grown by pad m all round. */
export const grownBox = (b, pad = 0) => ({ min: b.min.map((v) => v - pad), max: b.max.map((v) => v + pad) });

/** The box round points ([[x, y, z], …]); null for none. */
export function pointsBox(points) {
  const P = (points ?? []).filter((p) => p && p.every(Number.isFinite));
  if (!P.length) return null;
  return { min: [0, 1, 2].map((k) => Math.min(...P.map((p) => p[k]))), max: [0, 1, 2].map((k) => Math.max(...P.map((p) => p[k]))) };
}

/** The box round two boxes (either may be null). */
export function unionBox(a, b) {
  if (!a) return b ?? null;
  if (!b) return a;
  return { min: a.min.map((v, k) => Math.min(v, b.min[k])), max: a.max.map((v, k) => Math.max(v, b.max[k])) };
}

/** Head and shoulders: his head's region box with his shoulders' joints (grown by pad) in it. */
export const headShouldersBox = (head, shoulders, pad = 0) => {
  const s = pointsBox(shoulders);
  return unionBox(head, s ? grownBox(s, pad) : null);
};

/**
 * The mouth's frame: the box round its landmarks' points (the lips' top and bottom, its corners, as posed), its centre moved
 * by F.shift, half sizes at least F.half and the points' own half extent plus F.pad; null with no points, or when their
 * middle is further than F.near from the head joint (a mesh not yet posed: the head joint's offset then, mouthAt).
 */
export function mouthBox(points, head, F) {
  const b = pointsBox(points);
  if (!b) return null;
  const mid = b.min.map((v, k) => (v + b.max[k]) / 2);
  if (head && F.near != null && Math.hypot(mid[0] - head[0], mid[1] - head[1], mid[2] - head[2]) > F.near) return null;
  const at = mid.map((v, k) => v + (F.shift?.[k] ?? 0));
  const half = mid.map((_, k) => Math.max(F.half?.[k] ?? 0, (b.max[k] - b.min[k]) / 2 + (F.pad ?? 0)));
  return regionBox(at, half);
}

/** The head joint plus at ([right, up, forward] m) turned by the head's quaternion ([x, y, z, w]). */
export function mouthAt(head, q, at) {
  const v = new THREE.Vector3(...at).applyQuaternion(new THREE.Quaternion(...(q ?? [0, 0, 0, 1])));
  return [head[0] + v.x, head[1] + v.y, head[2] + v.z];
}

/** The wheel's shapes (its parameters' defaults, its model file's paddles), its axle (a cylinder along z) and its centre (on the ground). */
export function wheelPlanShapes(E, D = DESIGNED) {
  const P = E.params ?? {};
  const val = (k, d) => P[k]?.value ?? d;
  const m = { radius: val('radius', 1.2), width: val('width', 0.8), kind: val('kind', 'undershot'), paddles: val('paddles', D.wheel.paddles), paddle: val('paddleDepth', D.wheel.paddleDepth) };
  const S = E.wheel;
  const shapes = wheelShapes(m, S);
  const axle = { part: 'axle', type: 'cylinder', r: S.axle.r, length: m.width + 2 * S.axle.past, z: 0, look: 'iron' };
  return { shapes: [...shapes, axle], axle, centre: [0, m.radius + D.wheel.lift, 0], m };
}

/** The great cabin's gallery lights: each pane (shipCabinGlass) and the gilt mullion beside it (shipGilt), in a row along x. */
export function cabinLightPanes(C = DESIGNED.cabinLight) {
  const out = [];
  for (let k = 0; k < C.panes; k++) {
    const x = (k - (C.panes - 1) / 2) * C.pitch;
    out.push({ size: C.pane, pos: [x, C.pane[1] / 2, 0], look: 'shipCabinGlass' });
    out.push({ size: C.mullion, pos: [x - C.pane[0] / 2 - C.mullion[0] / 2, C.pane[1] / 2, 0], look: 'shipGilt' });
  }
  return out;
}

/* ------------------------------------------------------------------ the browser's builders */

let ASSETS = null;
/** The bare body's assets (operator/rig.js loadSailorAssets, human.html's), loaded once. */
async function figureAssets() {
  const { loadSailorAssets } = await import('../operator/rig.js');
  ASSETS ??= loadSailorAssets({ lod: 'game' }).catch((e) => ((ASSETS = null), Promise.reject(e)));
  return ASSETS;
}

const nextFrame = () => new Promise((ok) => {
  let done = false;
  const go = () => done || ((done = true), ok());
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(go);
  setTimeout(go, 50);
});

/** The face held (human.html applyManual): the jaw, the lids, the mouth's spread, the brows, the corners, the upper lip, the gaze, the
 * tongue up and out; the press and the rolls let go (the lips parted by a held jaw); the ICT head's shapes and tongue by it. */
function holdPose(f, o, TONGUE_TE) {
  const F = f.face;
  if (!o || !F) return;
  F.A[0] = o.jaw ?? F.A[0];
  if (o.lid != null) F.A[1] = F.A[2] = o.lid;
  F.A[3] = o.wide ?? F.A[3];
  F.B[0] = o.browIn ?? F.B[0];
  F.B[1] = o.browOut ?? F.B[1];
  F.B[2] = o.corner ?? F.B[2];
  F.B[3] = o.lipUp ?? F.B[3];
  F.G[0] = o.gx ?? F.G[0];
  F.G[1] = o.gy ?? F.G[1];
  F.G[2] = o.squint ?? F.G[2];
  F.T[0] = o.tUp ?? F.T[0];
  F.T[1] = o.tOut ?? F.T[1];
  F.T[3] = 0;
  F.R[0] = F.R[1] = 0;
  if (f.ictOn && f.ictHead && f.faceLevel === 2) f.ictHead.pose(F, f.mat?.userData?.garment?.uTE?.value?.subarray(TONGUE_TE, TONGUE_TE + 8) ?? null);
}

/** (figureScene's) the mouth's landmarks as posed (the ICT head's vertices, its data's landmarks or operator/ictHead.js ICT_LANDMARKS, skinned, in the world); null without his ICT head. */
function mouthPoints(fig, names, LM) {
  const m = fig.ictMesh;
  const n = m?.geometry?.getAttribute?.('position')?.count ?? 0;
  if (!fig.ictOn || !m?.visible || !n || m.geometry.userData?.ictFar) return null;
  const v = new THREE.Vector3();
  const out = [];
  for (const k of names ?? []) {
    const idx = LM[k];
    if (!Number.isInteger(idx) || idx < 0 || idx >= n) return null;
    m.getVertexPosition(idx, v);
    out.push(m.localToWorld(v).toArray());
  }
  return out.length ? out : null;
}

/** (figureScene's) his hands down at his sides (human.html handsOn 'rest': no boxer's guard), unarmed only. */
function armsDown(fig, arms) {
  if (arms !== 'rest' || fig.loadout !== 'unarmed') return;
  fig.weapon = 'none';
  fig.handPose = null;
}

/** A figure as human.html makes one (the bare body, stripped of the soldier's kit, unarmed, idle), dressed and posed by the plan, settled. */
async function figureScene(plan, D = DESIGNED) {
  const t0 = performance.now();
  const [{ OperatorFigure, loadAnatAssets, sculptStatus }, { stripKit }, { faceView }, { outfitFor }, { loadHeadPreset }, { loadTeethSet }, { loadTongueSet }, { hairPending }, { drapesPending, dressedNow, prefetchAnat, paintedOn, anatReady }, { sexBody }, { anatomyRegionBox }, { TONGUE_TE }, { ICT_LANDMARKS }, { workers }] = await Promise.all([
    import('../operator/rig.js'),
    import('../render/bareFigure.js'),
    import('../operator/faceAnim.js'),
    import('../ui/humanLabUx.js'),
    import('../objects/headPreset.js'),
    import('../people/body/teethSet.js'),
    import('../people/body/tongueSet.js'),
    import('../operator/hairGroom.js'),
    import('../operator/clothFigure.js'),
    import('../sim/bodyDesign.js'),
    import('../operator/anatomyLayers.js'),
    import('../operator/faceTeeth.js'),
    import('../operator/ictHead.js'),
    import('../ui/workers.js'),
  ]);
  const page = { drapesPending, anatReady, hairPending, workers: () => workers.info(), sculptStatus };
  // (his loads first, on a clock of their own (designed.settle.loadSec): his assets, his bare body (sculpted and skinned, in
  // workers and on the page: slow on a fresh page, nothing kept yet), his head, teeth or tongue set; the dressing's clock
  // starts once he is built (WP-DESIGNTHUMBS4: the one clock from the start left a fresh page's first figures no time to dress)
  const loadLeft = () => Math.max(0, (D.settle.loadSec ?? D.settle.maxSec) * 1000 - (performance.now() - t0));
  const within = (p) => Promise.race([p.then(() => true, () => false), new Promise((ok) => setTimeout(() => ok(false), loadLeft()))]);
  const AP = figureAssets();
  const A = (await within(AP)) ? await AP : null;
  if (!A) throw new Error(`not loaded in ${D.settle.loadSec ?? D.settle.maxSec} s: his assets ${JSON.stringify(waitState(null, { ...page, phase: 'assets', loadMs: performance.now() - t0 }))}`);
  // (his bare body awaited before he is built: else his garments wait for it, his old painted clothes on; WP-DESIGNTHUMBS3)
  if (!(await within(prefetchAnat(loadAnatAssets, A.lod ?? 'game'))))
    throw new Error(`not loaded in ${D.settle.loadSec ?? D.settle.maxSec} s: his bare body ${JSON.stringify(waitState(null, { ...page, phase: 'bare body', loadMs: performance.now() - t0 }))}`);
  // (every face fully animated, as human.html: no view's distance)
  faceView.on = false;
  if (plan.preset) await within(loadHeadPreset(plan.preset));
  if (plan.teeth) await within(loadTeethSet(plan.teeth));
  if (plan.tongue) await within(loadTongueSet(plan.tongue));
  const loadMs = performance.now() - t0;
  const t1 = performance.now();
  const fig = new OperatorFigure(A, { zones: false, loadout: 'unarmed' });
  fig.autoDetail = false;
  stripKit(fig, A);
  // (an outfit: its own garments alone; else { id: 'bare' } and the plain dress in his looks)
  fig.setOutfit?.(typeof plan.outfit === 'string' ? outfitFor(plan.outfit, plan.seed ?? D.seed) : plan.outfit);
  if (plan.body) fig.setBody(sexBody(plan.body));
  fig.setLooks(plan.looks);
  armsDown(fig, plan.arms);
  // (his cloth at the near rung on his bare body, his painted clothes off: not the far or painted mode a small picture's distance
  // or a fresh page's late bare body would give)
  dressForPicture(fig, D, paintedOn);
  fig.play('idle', { fade: 0 });
  // (stepped until his head (the ICT head, not its far rung), hair and clothes are in (his garments drawn on his bare body, not
  // the soldier's painted clothes meanwhile: clothFigure.js dressedNow; at the rules' rung: pictureCloth), then a few frames more:
  // human.html's ready)
  const headIn = () => fig.ictOn && !fig.ictMesh?.geometry?.userData?.ictFar;
  let settled = null;
  for (let k = 0; ; k++) {
    fig.update(D.settle.dt);
    // (his bare body in after he was built (its promise's own bareOn): his cloth set for the picture again)
    if (fig.cloth?.cloth && (fig.cloth.tier !== (D.cloth?.tier ?? 0) || (fig.cloth.items.length && !fig.cloth.bare && !fig.cloth.dressing))) dressForPicture(fig, D, paintedOn);
    holdPose(fig, plan.pose, TONGUE_TE);
    await nextFrame();
    const inNow = headIn() && !hairPending() && !drapesPending() && !fig.hair?.waiting && !fig.cloth?.dressing && !fig.cloth?.waitDrape && dressedNow(fig) && pictureCloth(fig).ok;
    const v = settleVerdict({ k, ms: performance.now() - t1, inNow, settled }, D.settle);
    settled = v.settled;
    if (v.stop) break;
  }
  holdPose(fig, plan.pose, TONGUE_TE);
  // (not dressed by the end: no picture, rather than his old painted clothes kept as his picture)
  const dressed = dressForPicture(fig, D, paintedOn);
  if (!dressed.ok) {
    const why = waitState(fig, { ...page, phase: 'dressing', loadMs, dressMs: performance.now() - t1 });
    fig.dispose?.();
    throw new Error(`not dressed in ${D.settle.maxSec} s: cloth ${JSON.stringify(dressed)}; waiting ${JSON.stringify(why)}`);
  }
  fig.group.updateMatrixWorld(true);
  let box = null;
  const F = D.frames[plan.frame] ?? {};
  if (plan.frame === 'mouth' || plan.frame === 'tongue') {
    // (the mouth's own bounds: its lip landmarks as posed; not posed yet, the head joint's offset)
    const h = fig.bones.head;
    const p = h.getWorldPosition(new THREE.Vector3()).toArray();
    box = mouthBox(mouthPoints(fig, F.landmarks, fig.ictHead?.D?.landmarks ?? ICT_LANDMARKS), p, F);
    if (!box) {
      const q = h.getWorldQuaternion(new THREE.Quaternion()).toArray();
      box = regionBox(mouthAt(p, q, F.at), F.half);
    }
  } else if (plan.frame === 'head') {
    // (head and shoulders: his head's region with his shoulders' joints)
    const b = anatomyRegionBox(fig, 'head');
    const sh = (F.shoulders ?? []).map((n) => fig.bones[n]?.getWorldPosition(new THREE.Vector3()).toArray()).filter(Boolean);
    box = b ? headShouldersBox(b, sh, F.pad ?? 0) : null;
  } else {
    const b = anatomyRegionBox(fig, 'whole');
    box = b ? grownBox(b, F.pad ?? 0) : null;
  }
  return { group: fig.group, box, rules: frameRules(plan.frame), dispose: () => fig.dispose?.() };
}

/** The water wheel as render/waterworks.js draws it (its shapes' geometries and looks), its axle along z, on the ground. */
async function wheelScene(plan) {
  const [{ shapeGeometry }, { mat }] = await Promise.all([import('../render/waterworks.js'), import('../render/materials.js')]);
  const looks = new Map();
  const look = (k) => {
    if (!looks.has(k)) {
      const { kind, ...opts } = plan.looks[k];
      looks.set(k, mat(kind, opts));
    }
    return looks.get(k);
  };
  const g = new THREE.Group();
  g.name = 'designed:water-wheel';
  const wheel = new THREE.Group();
  wheel.position.set(...plan.centre);
  g.add(wheel);
  for (const s of plan.shapes) {
    const o = new THREE.Mesh(shapeGeometry(s, plan.segments), look(s.look));
    o.name = s.part;
    if (s.pos) o.position.set(...s.pos);
    else o.position.z = s.z ?? 0;
    o.rotation.z = s.rz ?? 0;
    o.castShadow = o.receiveShadow = true;
    wheel.add(o);
  }
  return { group: g, box: null, rules: RULES, dispose: () => g.traverse((o) => o.geometry?.dispose?.()) };
}

/**
 * The cabin glass lit (WP-DESIGNTHUMBS2: drawn see-through at 0.42 its panes came out flat grey, the dark backdrop through them):
 * her palette's glass with its glow at the night's intensity; opaque (the rules'): solid, its tint the glow's, as a lit
 * window reads at night. (pure)
 */
export function litGlass(opts, plan) {
  const o = { ...opts, emissiveIntensity: plan.lit };
  if (plan.opaque) Object.assign(o, { transparent: false, opacity: 1, depthWrite: true, color: o.emissive ?? o.color });
  return o;
}

/** The frigate's gallery lights: her palette's cabin glass, lit as at night, and gilt (render/frigate.js SHIP_PALETTE). */
async function cabinLightScene(plan) {
  const [{ SHIP_PALETTE }, { mat }] = await Promise.all([import('../render/frigate.js'), import('../render/materials.js')]);
  const g = new THREE.Group();
  g.name = 'designed:frigate-cabin-light';
  for (const P of plan.panes) {
    const [kind, opts] = SHIP_PALETTE[P.look];
    const o = new THREE.Mesh(new THREE.BoxGeometry(...P.size), mat(kind, P.look === 'shipCabinGlass' ? litGlass(opts, plan) : opts));
    o.position.set(...P.pos);
    o.name = P.look;
    g.add(o);
  }
  return { group: g, box: null, rules: RULES, dispose: () => g.traverse((o) => o.geometry?.dispose?.()) };
}

/** What the stage pictures for a plan: { group, box (null: the group's own bounds), rules (its framing), dispose() }. */
export async function designedScene(E, plan = designedPlan(E)) {
  if (!plan) return null;
  if (plan.kind === 'figure') return figureScene(plan);
  if (plan.kind === 'wheel') return wheelScene(plan);
  if (plan.kind === 'cabinLight') return cabinLightScene(plan);
  return null;
}
