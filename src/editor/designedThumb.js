/**
 * The pictures of the objects made by their design with no model file (FEAT-270, FEAT-303, WP-DESIGNTHUMBS): the picture
 * page (tools/objectThumbs.html, editor/objectThumb.js drawObject) and the Open dialog's live pictures build each from its
 * entry as human.html builds it, framed so the whole thing shows:
 *  - a head preset (anatomy/heads/<id>, objects/headPreset.js): the figure with that head (looks.face.head), his sex's
 *    body, sex and hair (src/files/rules/humanHeads.json male, female), his head framed;
 *  - the ICT head (anatomy/heads/ict-face): the figure with the one size fits all head, his head framed;
 *  - a teeth set (anatomy/teeth/<id>, models/teethSet.js): the figure with it (looks.face.teeth), his mouth held open, the
 *    mouth framed from the front (as human.html's &teeth=<id>&jaw=0.8);
 *  - a tongue set (anatomy/tongues/<id>, models/tongueSet.js): the figure with it (looks.face.tongue), the tongue out, the
 *    mouth framed (as &tongueSet=<id>&jaw=…&tongue=0,…);
 *  - an outfit (kit/outfits/<id>, people/kit/outfits.js): the bare figure dressed in it for the rules' seed (as human.html's
 *    &outfit=<id>: ui/humanLabUx.js outfitFor), the whole figure framed;
 *  - the figure (creatures/humans/human): the bare body (&bare=1), the whole figure framed;
 *  - the water wheel (props/water/water-wheel): the wheel as render/waterworks.js draws it (models/wheelDrawn.js
 *    wheelShapes from its parameters' defaults and its entry's wheel block) with its axle;
 *  - the frigate's cabin light (ships/parts/frigate-cabin-light): the great cabin's gallery lights (render/frigateHull.js),
 *    lit as at night.
 * The numbers: src/files/rules/objectThumbs.json designed.
 *
 *   designedPlan(entry)              → what to build for it (pure): { kind: 'figure', frame, looks, body, outfit, pose,
 *                                      preset, teeth, tongue } | { kind: 'wheel', m, axle, centre } | { kind: 'cabinLight' }
 *                                      | null (not one of these: its layout's shapes, objectThumb.js designedModel)
 *   designedBuildable(entry)         is it built by the picture page (a plan, an animal head, or its layout's shapes)? (pure)
 *   frameRules(frame)                the framing rules for a plan's frame (the top level's with the frame's over them) (pure)
 *   regionBox(at, half)              → { min, max } round a point (pure)
 *   grownBox(box, pad)               → the box grown by pad m all round (pure)
 *   mouthAt(head, quat, at)          → the mouth's point: the head joint plus at in the head's frame (pure; quat [x, y, z, w])
 *   wheelPlanShapes(entry)           → the wheel's shapes (models/wheelDrawn.js wheelShapes) and its axle's (pure)
 *   cabinLightPanes(R)               → the gallery lights' boxes: [{ size, pos, look }] (pure)
 *   designedScene(entry, plan, o)    → Promise of { group, box, rules, dispose() }: what the stage pictures (a browser)
 */
import * as THREE from 'three';
import RULES from '../files/rules/objectThumbs.json' with { type: 'json' };
import HEADS from '../files/rules/humanHeads.json' with { type: 'json' };
import { designedShapes } from './objectThumb.js';
import { wheelShapes } from '../models/wheelDrawn.js';

export const DESIGNED = RULES.designed;

const MODEL_EXT = /\.(glb|gltf|obj|fbx|ply|stl)$/i;
const figure = (frame, extra) => ({ kind: 'figure', frame, looks: { ...DESIGNED.looks }, body: null, outfit: { id: 'bare' }, pose: null, preset: null, teeth: null, tongue: null, ...extra });

/** What the picture page builds for an entry made by its design (see the head of this file), or null. */
export function designedPlan(E, D = DESIGNED) {
  const from = E?.design?.from;
  if (!from) return null;
  if (from === 'headPreset' && E.headPreset) {
    const H = HEADS.heads[E.headPreset.woman ? 'female' : 'male'];
    return figure('head', { preset: E.id, body: H.body ?? null, looks: { ...D.looks, face: { head: E.id }, sex: H.sex, hair: H.hair ?? D.looks.hair } });
  }
  if (from === 'ictHead') return figure('head');
  if (from === 'teethSet' && E.teethSet) return figure('mouth', { teeth: E.id, pose: { ...D.mouth.teeth }, looks: { ...D.looks, face: { teeth: E.id } } });
  if (from === 'tongueSet' && E.tongueSet) return figure('mouth', { tongue: E.id, pose: { ...D.mouth.tongue }, looks: { ...D.looks, face: { tongue: E.id } } });
  if (from === 'outfit' && E.outfit) return figure('whole', { outfit: E.id, seed: D.seed });
  if (from === 'figure') return figure('whole');
  if (E.wheel && E.params?.radius) {
    const { shapes, axle, centre } = wheelPlanShapes(E, D);
    return { kind: 'wheel', shapes, axle, centre, looks: E.wheel.looks, segments: E.wheel.segments?.[0] ?? 40 };
  }
  if (E.id === 'ships/parts/frigate-cabin-light') return { kind: 'cabinLight', panes: cabinLightPanes(D.cabinLight), lit: D.cabinLight.lit };
  return null;
}

/** Is it built by the picture page: a plan of its own, an animal head (objectThumb.js animalHeadModel), or its layout's shapes (a water prop)? A model file: not made by its design. */
export function designedBuildable(E) {
  if (!E?.design?.from) return false;
  return !!designedPlan(E) || !!E.animalHead || designedShapes(E).length > 0;
}

/** The framing rules for a plan's frame: the top level's (objectThumb.js thumbFrame) with the frame's own over them. */
export function frameRules(frame, rules = RULES) {
  const F = rules.designed?.frames?.[frame] ?? {};
  const { pad, at, half, ...over } = F;
  return { ...rules, ...over };
}

/** A box of half sizes half round a point. */
export const regionBox = (at, half) => ({ min: at.map((v, k) => v - half[k]), max: at.map((v, k) => v + half[k]) });

/** The box grown by pad m all round. */
export const grownBox = (b, pad = 0) => ({ min: b.min.map((v) => v - pad), max: b.max.map((v) => v + pad) });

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

/** The mouth view's pose held (human.html applyManual): the jaw, the tongue up and out; the ICT head's shapes and tongue by it. */
function holdPose(f, o, TONGUE_TE) {
  const F = f.face;
  if (!o || !F) return;
  F.A[0] = o.jaw ?? F.A[0];
  F.T[0] = o.tUp ?? F.T[0];
  F.T[1] = o.tOut ?? F.T[1];
  F.T[3] = 0;
  F.R[0] = F.R[1] = 0;
  if (f.ictOn && f.ictHead && f.faceLevel === 2) f.ictHead.pose(F, f.mat?.userData?.garment?.uTE?.value?.subarray(TONGUE_TE, TONGUE_TE + 8) ?? null);
}

/** A figure as human.html makes one (the bare body, stripped of the soldier's kit, unarmed, idle), dressed and posed by the plan, settled. */
async function figureScene(plan, D = DESIGNED) {
  const [{ OperatorFigure }, { stripKit }, { faceView }, { outfitFor }, { loadHeadPreset }, { loadTeethSet }, { loadTongueSet }, { hairPending }, { drapesPending }, { sexBody }, { anatomyRegionBox }, { TONGUE_TE }] = await Promise.all([
    import('../operator/rig.js'),
    import('../render/bareFigure.js'),
    import('../operator/faceAnim.js'),
    import('../ui/humanLabUx.js'),
    import('../objects/headPreset.js'),
    import('../models/teethSet.js'),
    import('../models/tongueSet.js'),
    import('../operator/hairGroom.js'),
    import('../operator/clothFigure.js'),
    import('../sim/bodyDesign.js'),
    import('../operator/anatomyLayers.js'),
    import('../operator/faceTeeth.js'),
  ]);
  const A = await figureAssets();
  // (every face fully animated, as human.html: no view's distance)
  faceView.on = false;
  if (plan.preset) await loadHeadPreset(plan.preset).catch(() => null);
  if (plan.teeth) await loadTeethSet(plan.teeth).catch(() => null);
  if (plan.tongue) await loadTongueSet(plan.tongue).catch(() => null);
  const fig = new OperatorFigure(A, { zones: false, loadout: 'unarmed' });
  fig.autoDetail = false;
  stripKit(fig, A);
  fig.setOutfit?.(typeof plan.outfit === 'string' ? outfitFor(plan.outfit, plan.seed ?? D.seed) : plan.outfit);
  if (plan.body) fig.setBody(sexBody(plan.body));
  fig.setLooks(plan.looks);
  fig.play('idle', { fade: 0 });
  // (stepped until his head, hair and clothes are in, then a few frames more: human.html's ready)
  const t0 = performance.now();
  let settled = null;
  for (let k = 0; ; k++) {
    fig.update(D.settle.dt);
    holdPose(fig, plan.pose, TONGUE_TE);
    await nextFrame();
    const inNow = k >= D.settle.minFrames && fig.ictOn && !hairPending() && !drapesPending() && !fig.hair?.waiting && !fig.cloth?.dressing;
    if (inNow) settled ??= k;
    if ((settled != null && k - settled >= D.settle.afterFrames) || performance.now() - t0 > D.settle.maxSec * 1000) break;
  }
  holdPose(fig, plan.pose, TONGUE_TE);
  fig.group.updateMatrixWorld(true);
  let box;
  if (plan.frame === 'mouth') {
    const h = fig.bones.head;
    const p = h.getWorldPosition(new THREE.Vector3()).toArray();
    const q = h.getWorldQuaternion(new THREE.Quaternion()).toArray();
    const F = D.frames.mouth;
    box = regionBox(mouthAt(p, q, F.at), F.half);
  } else {
    const b = anatomyRegionBox(fig, plan.frame === 'head' ? 'head' : 'whole');
    box = b ? grownBox(b, D.frames[plan.frame]?.pad ?? 0) : null;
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

/** The frigate's gallery lights: her palette's cabin glass, lit as at night, and gilt (render/frigate.js SHIP_PALETTE). */
async function cabinLightScene(plan) {
  const [{ SHIP_PALETTE }, { mat }] = await Promise.all([import('../render/frigate.js'), import('../render/materials.js')]);
  const g = new THREE.Group();
  g.name = 'designed:frigate-cabin-light';
  for (const P of plan.panes) {
    const [kind, opts] = SHIP_PALETTE[P.look];
    const o = new THREE.Mesh(new THREE.BoxGeometry(...P.size), mat(kind, P.look === 'shipCabinGlass' ? { ...opts, emissiveIntensity: plan.lit } : opts));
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
