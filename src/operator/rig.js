/**
 * The operator rig: the sculpt (sculpt.js) skinned to a 21-bone skeleton, a library of
 * animation clips baked from key poses, and OperatorFigure, one animated soldier.
 *
 *  - Separate objects: the person (skinned), the rifle, its magazine, the helmet and the
 *    backpack are meshes on their own bones. Any of them can be detached into a rigid body
 *    (PhysicsWorld) and put back.
 *  - The hands hold the rifle by inverse kinematics: every key pose places the rifle first and
 *    solves both arms to its grips, so a hand can let go (running arm swing, reload, throwing,
 *    signals, swimming) and come back.
 *  - Armed and unarmed: without a rifle every clip has an unarmed version (arms free), and the
 *    clips that need the rifle (shoot, reload) fall back to what an unarmed man would do.
 *  - Weapons: every soldier carries a compact carbine across his back as a secondary; when the
 *    rifle is gone he reaches over his shoulder, draws it and fights on. A flame trooper
 *    (loadout 'torch') has a flame gun and a fuel tank instead of the rifle: it fires only
 *    standing (the 'flame' clip); crouched or prone he just holds it.
 *  - Drone: a trooper with a backpack slips it off, kneels, sets it down and opens it, lifts a
 *    quadcopter out, places it ahead of him, pulls his FPV goggles down and takes the controller;
 *    the drone spins up, climbs and circles over its target (droneTarget) while he stays put;
 *    given a droneGoal it flies there instead (scouting), higher and faster.
 *  - Weapon switching (switchWeapon): the rifle goes onto his back, the carbine back over the
 *    shoulder, the combat knife (sheathed on the right thigh) comes out into a fighting stance and
 *    stabs. Each put-away ends and each draw begins with the hands free at his sides. A flash-bang
 *    on the belt, bowled underarm.
 *  - Armour: the plate carrier is a mesh of its own over the shirt (setArmour). setLook bends the
 *    upper body up or down over any clip, the rifle with it. He rappels down a wall on a rope and
 *    peeks down over an edge lying prone.
 *  - Parkour (ai/parkour.js): vaults over a low wall (speed, side, step-over: the left hand
 *    planted, the rifle in the right), a jump climb and a mantle onto a ledge (the rifle swung onto
 *    the back, both hands on the edge), drops (with a landing roll) and a slide into cover. Their
 *    root moves along the move's path (whoever plays them carries the figure along rootAt), so
 *    the body stays on the obstacle whatever its height.
 *  - Primaries (setPrimary): the rifle, a pump shotgun, a pistol, the gunner's machine gun, each
 *    held its own way (WEAPON_STYLE, from its rig file's hold: firearms.rig.json, GUN_HOLD; ai/weapons.js HANDLING
 *    says it in words): grips (the shotgun's pump, worked
 *    after every round; the pistol cupped), carry, aim (the pistol square to the target at arm's
 *    length, the flame gun from the hip), reloads; a set of clips baked for each (weaponClips) and
 *    swapped in as the weapon in his hands changes. allows(act): what that weapon lets him do.
 *    The carbine (short barrel, collapsible stock) and the marksman rifle (long barrel, scope,
 *    bipod) have meshes of their own, each with the points its hands go to (gunPoints). A pistol as
 *    the sidearm (setSidearm) sits in a holster on the right thigh: drawPistol takes it out into a
 *    two-handed grip (the long gun slung first), and it is aimed, fired and reloaded as a pistol.
 *  - In the water (ai/swim.js): swim, treadWater, swimStruggle (a heavy load), drown; diving (ai/dive.js): duckDive, swimUnder (breaststroke, frog kick), finKick, surfacing, and gearUp at the edge (DIVE). The diving kit drawn when worn (setLoadout): mask, fins, rebreather on the chest, scuba tank on the back, lead, dry bag.
 *  - Hit zones: cylinders on the bones (head, torso, pelvis, arms, legs) with a damage
 *    multiplier each, for picking; they can be shown.
 */
import { LIVE } from '../render/quality.js';
import { figureShadowHead } from '../render/figureShadow.js';
import { drawsFrom, objectModel, objectFileReady, loadObjectFiles } from '../render/objectFiles.js';
import { pistolModel } from '../render/closeCombat.js';
import { knows } from '../ai/skills.js';
import * as THREE from 'three';
import { tuned } from '../rig/rigTuning.js';
import { SC } from './sculpt.js';
import { bakeSkin, preIntTexture, SSS_STATE } from './skinA6.js';
import { TONES, toneOf, pigmentUniform, restAlbedo } from '../render/skinPigment.js';
import { makeOperatorMaterial, makeOperatorHeadMaterial, makeOperatorFarHeadMaterial, makeOperatorKitMaterial, makeOperatorNearMaterial } from './shader.js';
import { RigidSkinnedMesh } from './rigidSkin.js';
import { tearStep, clearTears, sweatStep, clearSweat } from './faceTears.js';
import { foldsOf, poseAUs, FOLD_RUNG } from './faceWrinkles.js';
import { IctHead, loadIctHead, ictHeadReady, ictCarries, ictRest, ictRelease, ictFaceKey, ICT_SLIDERS, HEAD as ICT_USE } from './ictHead.js';
import { loadIctFar, ictFarReady, ictFarRest, ictFarRelease, ictFarRests, ictFarKey, farCapOf, FAR_BUILD } from './ictFar.js';
import { farFaceFor, farFaceRelease, farFaceKey, pumpFarFaces, FAR_FACE, FAR_FACE_TEX } from './farFace.js';
import { headPresetReady, loadHeadPreset } from '../objects/headPreset.js';
import { rootKeys, rootAt as pkRootAt, mono, MOVES as PK_MOVES, PARKOUR } from '../ai/parkour.js';
import { rollKeys, rollAt, ROLLS, ROLL, ROLL_LABELS } from '../ai/evade.js';
import { wallContacts, contactPoint, WALL_RULES } from '../ai/wallMoves.js';
import { recoilSpec, recoilAt, pullTime, pumpTimes } from '../ai/recoil.js';
import { allows as handlingAllows } from '../ai/weapons.js';
import { MELEE, REACT } from '../ai/melee.js';
import { CLOSE, CLOSE_REACT } from '../ai/closeCombat.js';
import { PEEK_CLIPS, PEEK_LABELS } from '../ai/peek.js';
import { TORCH_T } from '../ai/flashlight.js';
import { makeLightBeam } from '../render/lightBeams.js';
import { followKit } from './kitFollow.js';
import { carryPose } from '../objects/carry.js';
import { FAST, ZIP, RAPPEL_QUICK, ROPE_T, WINDOW } from '../ai/rope.js';
import { RT_T } from '../ai/retreat.js';
import { WHEEL_PHASE_RANGE } from '../sim/carPhysics.js';
import { BIKES, BIKE_GEO, HIP_UP, ANKLE_ON, WRIST_BACK, gripAt, pedalAt, bikeToFigure } from '../sim/bikeDynamics.js';
import { PRIMARY as KIT_PRIMARY, fullKit, asPerson } from '../ai/loadout.js';
import { PISTOLS, HOLSTERS } from '../ai/agentKit.js';
import { BOW, CARRY as BOW_CARRY, bowTimes, bowPhase, bowGrip, anchor as bowAnchor, TAKE_GRAB } from '../ai/archery.js';
import { makeBow, bowStep, wearQuiver } from './bowRig.js';
import { crossbowStep } from './crossbowRig.js';
import { XBOW, SPAN, spanTimes, xbowPhase } from '../ai/crossbow.js';
import { braceFrame, leverAt } from './crossbowSpan.js';
import { bannerStep } from './bannerCloth.js';
import { makePipe, pipeStep, pipeBack } from './blowpipeRig.js';
import { pipeTimes, pipePhase, pipeGrips, PIPE_GRAB, HOLD, lowGrips, backHand } from '../ai/blowpipe.js';
import { AdjustLayer, compileAdjust, compileCustom, compiledK, easeRateAt, solveLimb } from './animAdjust.js';
import { groundFit } from './groundIK.js';
import { handReach } from './handReach.js';
import { FigureMotion } from './motionMatch.js';
import { CUSTOM, OVERRIDE, isCustomId } from '../ai/customReg.js';
import { fireCues } from '../audio/cues.js';
import { garmentOf, faceOf } from './garment.js';
import { faceUniforms, faceKey, faceValue } from '../sim/faceSculpt.js';
import { personLooks } from '../sim/personLooks.js';
import { crowdHairLooks } from '../sim/crowdHair.js';
import { sightOf, eyeLookOf, yearsOfLooks } from '../sim/eyeSight.js';
import { NECK_TURN, clampTurn, splitTurn, lookSplit, lookMaxOf, turnEuler, turnOf, neckShadeOf } from '../sim/neckTurn.js';
import { shapeValues, headShapeUniforms } from '../sim/headShape.js';
import { NeckBend } from './neckBend.js';
// (FEAT-476: close combat's marks on his face drawn up close: the skin's slots, his own head's swelling, the lids)
import { faceMarkSlots, faceMarkLids, faceSwellStep } from './faceMarksFig.js';
import { FACE_MARKS, faceMarksOf } from '../sim/faceMarks.js';
import { figureSkinCloth } from './headClothFig.js';
import { teethSetReady, loadTeethSet, teethSet } from '../people/body/teethSet.js';
import { teethUniforms, TEETH_SHOW, TONGUE_TE, TC as TEETH_TC } from './faceTeeth.js';
import { toothMoves } from '../sim/teethVary.js';
import { tongueSet, tongueSetReady, loadTongueSet, packTongue, HUMAN_TONGUE } from '../people/body/tongueSet.js';
import { attachHair } from './hairGroom.js';
import { attachCloth } from './clothFigure.js';
import { clothGait, gaitOf, clothHeel, heelPose, heelLift } from '../sim/clothPattern.js';
import { kitBare } from './kitFit.js';
import { stepBodyHair, disposeBodyHair } from './bodyHairFig.js';
import { rivuletsOnFigure } from './bodyWeatherFig.js';
import { outfitDress, withOutfitGear } from '../people/kit/outfits.js';
import { clearHeld, easeWrists } from './heldItems.js';
import { wearKitGear, kitObjectModel, kitPose, kitUnpose, kitLadder, kitCover, kitHair, clothHair, tattooArt, weaponModel, gripFrame, pointObject, jewelParts, wearJewellery, jewelsUnder } from './kitGear.js';
import { followHeadJewels, followFingerJewels } from './headJewels.js';
import { HAIR_ACC, pressOf, pressKey } from '../sim/hairAccessories.js';
import { jewelEntry, jewelModelOf, entryPoints, isHeadJewel } from '../sim/headJewellery.js';
import { bandagesStep, followFingerBandages, dropBandages } from './bandages.js';
import { wearBraces, followBraces, showBraces } from './teethBraces.js';
import { wearMhEyesTeeth } from './mhEyesTeeth.js';
import { FaceAnim, faceView, faceLod, FACE_ONCE } from './faceAnim.js';
import { FC } from './faceRig.js';
// (WP-EMOKEYS: a clip's emotion keys, sampled where his face shows its expression)
import { emotionTrackAt } from '../sim/emotionKeys.js';
import { stepEyes } from './eyeAim.js';
import { applyMakeup, applyLips } from './faceMakeup.js';
import { createLips, lipLick } from '../sim/lipCracks.js';
import { people, RUNG, rungAllows, peopleTier } from '../render/people.js';
import { normalizeBody, layout, I3, diag3, axis3, uni3, bf, legK, armK, stature, isAverageSkeleton, asymK } from '../sim/body.js';
import { jiggle } from '../sim/softBodies.js';
import { jiggleSpec } from '../sim/bodyDesign.js';
import { SOFT_SKIN, pressValues, sitsOn, easeTo } from '../sim/softSkin.js';
import { fleshFigure, fleshDetail, fleshRelease, skinAgeOn, bodyScarsOn } from './sculptLayers.js';
import { ageFace, bodyAtAge } from '../sim/ageLook.js';
import { cachedParts, keepPart } from './sculptCache.js';
import { loadBakedParts, partCodeVersion, bakedIndex, partKey as sculptPartKey } from '../files/figureSculpt.js';
import { figureCacheOn, inputHash, builderVersion, warmFigureCache, warmRecent, takeCached, keepCached, loadStat } from './figureCache.js';
import { vertexCurvature, bakeCurvature, bakeThin, SKIN_RULES } from './skinA6.js';
import { loadWornGear } from './wornGear.js';
import { SEGMENT, segmentOf } from '../sim/anatomy.js';
import { anatomyGroups, mergeByMaterial, dressForVision } from '../render/anatomyVision.js';
import { workers } from '../ui/workers.js';
import { mat } from '../render/materials.js';
import { detailStep, humanDetailRig } from './figureDetail.js';
import { digitJointList } from '../rig/rigDetail.js';
import { fingerGrooves } from './handGrooves.js';
import { SOLE } from './clothFolds.js';
import { markNails } from './handSculpt.js';
import { hingeIK, limitEnd, jointLimits } from './jointLimits.js';
import { clipObjectOf, clipLength, travelAt, handTargets } from '../sim/clipObjects.js';
import { phonePlaceAt, PHONE_RULES, PHONE_CLIPS, PHONE_LOOPS } from '../sim/phoneCalls.js';
import { phoneStep } from './phoneHold.js';
import { dqSkeleton, dqDepthMaterials } from './dqSkin.js';
// (FEAT-467: the stretcher's carry and the fire hose, their numbers: src/files/rules/rescueGear.json)
import { RESCUE } from '../sim/rescueGear.js';

const V3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const UP = new THREE.Vector3(0, 1, 0);
// (WP-TONGUESNEEZE: his trunk leant forward about his side, as the IK pose's lean)
const SIDE_X = new THREE.Vector3(1, 0, 0);
export const P = SC.P;
const TAU = Math.PI * 2;
const { sin, cos } = Math;
const mx0 = (v) => Math.max(0, v);
export const sm01 = (t) => {
  t = Math.max(0, Math.min(1, t));
  return t * t * (3 - 2 * t);
};

/* ================= skeleton ================= */
/**
 * The bare body's neck skinned (skinRange 'anat', FEAT-307; human.rig.json tuning, group anatNeck): above y0 (m, bind) its
 * trunk within r of the neck's axis (z its middle; fading out over fade further) goes from the chest to the neck bone over
 * rise, and to the head's from head over headFade (as the sculpted face's neck: skinRange 'face').
 */
export const ANAT_NECK = tuned('human#human', { y0: 1.47, rise: 0.06, head: 1.505, headFade: 0.05, r: 0.08, fade: 0.04, z: 0.005 }, { group: 'anatNeck' });
export const MGRAB = V3(P.rw([0.452, -0.175, 0]));
const FG0 = V3(P.rw([0.56, -0.046, 0]));
export const BONES = [
  ['root', null, [0, 0, 0]], ['hips', 'root', [0, 0.97, 0]], ['spine', 'hips', [0, 1.1, 0]], ['chest', 'spine', [0, 1.28, 0]],
  ['neck', 'chest', [0, 1.47, 0.005]], ['head', 'neck', [0, 1.6, 0.01]],
  ['upperArmR', 'chest', P.SR], ['foreArmR', 'upperArmR', SC.ARMS[0].E], ['handR', 'foreArmR', P.WR],
  ['upperArmL', 'chest', P.SL], ['foreArmL', 'upperArmL', SC.ARMS[1].E], ['handL', 'foreArmL', P.WL],
  ['weapon', 'chest', P.B], ['mag', 'weapon', MGRAB.toArray()],
  ['bag', 'root', [0, 1.28, 0]], ['drone', 'root', [0, 1.25, -0.25]],
  ['thighR', 'hips', [-0.1, 0.95, 0]], ['shinR', 'thighR', [-0.115, 0.52, 0.045]], ['footR', 'shinR', [-0.125, 0.1, 0]],
  ['thighL', 'hips', [0.1, 0.95, 0]], ['shinL', 'thighL', [0.115, 0.52, 0.045]], ['footL', 'shinL', [0.125, 0.1, 0]],
];
export const BI = {};
export const REST = {};
BONES.forEach((b, i) => {
  BI[b[0]] = i;
  REST[b[0]] = V3(b[2]);
});

function segParam(p, a, b) {
  const ab = b.clone().sub(a);
  const t = p.clone().sub(a).dot(ab) / ab.lengthSq();
  const tc = Math.max(0, Math.min(1, t));
  return { t, d: p.distanceTo(a.clone().addScaledVector(ab, tc)) };
}
/**
 * Where p is along a limb of two segments (a to b, b to c: 0 at a, 1 at the joint b, 2 at c): the reading of the segment
 * nearer it, blended into the other's over SKIN_SEAM.crease (m) of the difference of their distances (WP-RIGCLOSE: picked
 * outright, a bent elbow's or knee's crease jumped from all upper arm to all forearm in one edge).
 */
function limbAlong(p, a, b, c) {
  const u = segParam(p, a, b), v = segParam(p, b, c);
  const R = SKIN_SEAM.crease;
  const s = R > 0 ? sm01((u.d - v.d) / (2 * R) + 0.5) : v.d < u.d ? 1 : 0;
  return u.t * (1 - s) + (1 + v.t) * s;
}
/** An arm's skin weights at p (its side R or L, t along it: limbAlong): the trunk's at its top fading into the upper arm's, then the forearm's past the elbow. */
function armWeights(p, side, t) {
  const wC = 1 - sm01((t + 0.05) / 0.3);
  // (FEAT-495, WP-SCRIPTRUN5: from upper arm to forearm over SKIN_SEAM.elbow [from, span] of t, was [0.88, 0.24]: the bind's
  // elbow bent 110°, a straight arm folded the back of it, the bind's corner, over a 7 cm blend into a ledge under a knob;
  // over 16 cm the fold spread soft)
  const wF = sm01((t - SKIN_SEAM.elbow[0]) / SKIN_SEAM.elbow[1]);
  const wU = Math.max(0, 1 - wC - wF);
  return [...trunk(p.y).map(([b, x]) => [b, x * wC]), ['upperArm' + side, wU], ['foreArm' + side, wF]];
}
/**
 * The hand's share of the skin at p by its wrist (FEAT-495, WP-SCRIPTRUN4; SKIN_SEAM wrist): the arm's mesh ended at the wrist
 * all forearm and the hands' mesh, sculpted round the bind's rifle grip (the wrist bent a right angle), all hand, its heel
 * running up to 10 cm along the forearm inside the arm's skin; a hand turned off that grip (a calm hand along its forearm)
 * swung that heel out of the forearm sideways, and the forearm's end out of the palm: a lump at the wrist. Now the skin goes
 * from the forearm's to the hand's across the plane halving the bind's bend at the hand's pivot (REST hand; the forearm's line
 * and the hand's own, CALM_HANDS.fingers), over wrist (m) either side of it. own: the mesh's own share where wrist is 0 (the
 * arm's 0, the hand's 1). side R or L. ring (the hands' mesh): only its ring round the forearm's own line shared (within
 * wristR of it, eased over wristRFade; tuckWrist's line): the palm's heel past it, which the bind's bent grip puts on the
 * forearm's side of that plane, stays the hand's (taken as the forearm's, the wrist measured 7 cm across, sim/measure.js).
 * → the hand's share 0..1.
 */
function wristShare(p, side, own, ring = false) {
  const W = SKIN_SEAM.wrist;
  if (!(W > 0)) return own;
  const c = REST['hand' + side];
  const n = (WRIST_N[side] ??= REST['hand' + side].clone().sub(REST['foreArm' + side]).normalize().add(V3(CALM_HANDS.fingers[side]).normalize()).normalize());
  const h = sm01(0.5 + ((p.x - c.x) * n.x + (p.y - c.y) * n.y + (p.z - c.z) * n.z) / (2 * W));
  if (!ring || !(SKIN_SEAM.wristR > 0)) return h;
  const A = (WRIST_A[side] ??= wristAxes(side)), a = A.a, u = A.u, O = SKIN_SEAM.tuckOff;
  const x = p.x - c.x, y = p.y - c.y, z = p.z - c.z, al = x * a.x + y * a.y + z * a.z;
  const rad = Math.hypot(x - a.x * al - u.x * O, y - a.y * al - u.y * O, z - a.z * al - u.z * O);
  return h + (1 - h) * sm01((rad - SKIN_SEAM.wristR) / Math.max(1e-4, SKIN_SEAM.wristRFade));
}
const WRIST_N = {};
/**
 * (FEAT-495, WP-SCRIPTRUN4) The bare hands' sculpt (sculpt.js bareHandOf: its wrist two capsules 7 cm up the forearm from the
 * hand's pivot) drawn in towards the forearm's line behind the wrist, in place, once (d: the sculpt's part in figure space,
 * toFigure): those capsules are centred on the hand's pivot, and the bare body's forearm ends round a line tuckOff (m) off
 * it towards the calm hand's fingers (CALM_HANDS.fingers): the hand turned off the grip, the heel stood out of the forearm's
 * side as a rod from the wrist up. From tuck behind the pivot along the forearm it is drawn over tuckLen onto the
 * forearm's own line, tuckKeep of its girth kept round it (SKIN_SEAM). The bake left as it is.
 */
function tuckWrist(d) {
  const { tuck: T, tuckLen: L, tuckOff: O, tuckKeep: K } = SKIN_SEAM;
  if (d.wristTucked || !(L > 0) || !d.lb) return;
  d.wristTucked = true;
  const P = d.pos, lb = d.lb, n = P.length / 3;
  for (let i = 0; i < n; i++) {
    const s = lb[i] === 4 ? 'R' : 'L', c = REST['hand' + s];
    const A = (WRIST_A[s] ??= wristAxes(s)), a = A.a, u = A.u;
    const x = P[i * 3] - c.x, y = P[i * 3 + 1] - c.y, z = P[i * 3 + 2] - c.z, al = x * a.x + y * a.y + z * a.z;
    if (al > -T) continue;
    const t = sm01((-al - T) / L), k = 1 - t * (1 - K), o = O * t;
    P[i * 3] = c.x + a.x * al + (x - a.x * al) * k + u.x * o;
    P[i * 3 + 1] = c.y + a.y * al + (y - a.y * al) * k + u.y * o;
    P[i * 3 + 2] = c.z + a.z * al + (z - a.z * al) * k + u.z * o;
  }
}
const WRIST_A = {};
/** (tuckWrist's) the forearm's direction at the wrist (a) and the calm hand's fingers' square to it (u), bind space. */
function wristAxes(s) {
  const a = REST['hand' + s].clone().sub(REST['foreArm' + s]).normalize(), f = V3(CALM_HANDS.fingers[s]).normalize();
  return { a, u: f.addScaledVector(a, -f.dot(a)).normalize() };
}
function trunk(y) {
  if (y < 0.98) return [['hips', 1]];
  if (y < 1.12) {
    const t = sm01((y - 0.98) / 0.14);
    return [['hips', 1 - t], ['spine', t]];
  }
  if (y < 1.28) {
    const t = sm01((y - 1.12) / 0.16);
    return [['spine', 1 - t], ['chest', t]];
  }
  return [['chest', 1]];
}
/**
 * Skin weights for the person's parts (by which sculpted group a vertex belongs to), and where on
 * the body each vertex is (G: region, along it) for the clothes the shader draws on him
 * (shader.js garment: 0 the trunk (y), 1 an arm (0 the shoulder, 1 the elbow, 2 the wrist), 2 a leg
 * (below 0 the seat, 1 the knee, 2 the ankle), 3 the head, 4 a hand).
 */
function skinWeights(name, pos, lb) {
  const S = skinStart(pos);
  skinRange(S, name, pos, lb, 0, pos.length / 3);
  return S;
}
/** skinWeights' arrays, to fill (skinRange). */
function skinStart(pos) {
  const n = pos.length / 3;
  return { SI: new Uint16Array(n * 4), SW: new Float32Array(n * 4), G: new Float32Array(n * 2) };
}
/** skinWeights over a slice of a large mesh a frame at a time (the bare body's: ~50 ms at once; PLAN3 GL). */
async function skinWeightsLater(name, pos, lb, per = 6000) {
  const S = skinStart(pos);
  const n = pos.length / 3;
  for (let i = 0; i < n; i += per) {
    if (i) await nextFrame();
    skinRange(S, name, pos, lb, i, Math.min(n, i + per));
  }
  return S;
}
function skinRange({ SI, SW, G }, name, pos, lb, i0, i1) {
  const p = new THREE.Vector3();
  const A = [0, 1].map((i) => ({ S: V3(SC.ARMS[i].S), E: V3(SC.ARMS[i].E), C: V3(SC.ARMS[i].C) }));
  const legs = [-1, 1].map((sx) => ({ hip: V3([sx * 0.1, 0.95, 0]), knee: V3([sx * 0.115, 0.52, 0.045]), ank: V3([sx * 0.125, 0.12, 0.005]) }));
  for (let i = i0; i < i1; i++) {
    p.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
    let w;
    G[i * 2 + 1] = p.y;
    if (name === 'hands') {
      // (WP-SCRIPTRUN4: its heel by the wrist shared with the forearm: wristShare)
      const s = lb[i] === 4 ? 'R' : 'L', h = wristShare(p, s, 1, true);
      w = [['hand' + s, h], ['foreArm' + s, 1 - h]];
      G[i * 2] = 4;
    }
    else if (name === 'face') {
      const t = sm01((1.555 - p.y) / 0.05);
      w = [['head', 1 - t], ['neck', t]];
      G[i * 2] = 3;
    } else if (name === 'legs' || (lb && (lb[i] === 6 || lb[i] === 7))) {
      // (the legs' mesh; the bare body's legs: sculpt.js anat, labels 6 and 7)
      const leg = (k) => {
        const L = legs[k], side = k ? 'L' : 'R';
        const a = limbAlong(p, L.hip, L.knee, L.ank);
        const wH = 1 - sm01((a + 0.04) / 0.26);
        const wS = sm01((a - 0.9) / 0.2);
        const wT = Math.max(0, 1 - wH - wS);
        const wF = sm01((0.16 - p.y) / 0.07);
        return { a, w: [['hips', wH * (1 - wF)], ['thigh' + side, wT * (1 - wF)], ['shin' + side, wS * (1 - wF)], ['foot' + side, wF]] };
      };
      // (WP-RIGCLOSE: across the crotch's middle the two legs' weights blended over SKIN_SEAM.mid either side, not split
      // at x = 0: the inseam tore between the thighs in a stride or a crouch)
      const X = SKIN_SEAM.mid, t = X > 0 ? sm01((p.x + X) / (2 * X)) : p.x < 0 ? 0 : 1;
      const own = leg(t < 0.5 ? 0 : 1);
      w = t <= 0 || t >= 1 ? own.w : [...leg(0).w.map(([b, x]) => [b, x * (1 - t)]), ...leg(1).w.map(([b, x]) => [b, x * t])];
      if (w !== own.w) {
        const m = new Map();
        for (const [b, x] of w) m.set(b, (m.get(b) ?? 0) + x);
        w = [...m];
      }
      G[i * 2] = 2;
      G[i * 2 + 1] = own.a;
    } else {
      const l = lb[i];
      if (l === 3 || l === 4) {
        const a = A[l - 3];
        const side = l === 3 ? 'R' : 'L';
        const t = limbAlong(p, a.S, a.E, a.C);
        w = armWeights(p, side, t);
        // (WP-SCRIPTRUN4 shared its end by the wrist with the hand (wristShare); FEAT-495, WP-SCRIPTRUN5: no more, the arm's
        // skin its forearm's to its end as before: the hands' ring round the forearm carries the wrist's blend (wristShare
        // ring), while the arm's share turned his cuffs' skin with the hand, out through his sleeves by 2-4 mm, and put his
        // whole body on the digits' skeleton (figureDetail.js fineSkin: a vertex of the hand's by a finger's root))
        G[i * 2] = 1;
        G[i * 2 + 1] = t;
      } else if (l === 5) {
        const t = sm01((p.y - 1.47) / 0.06) * 0.7;
        w = [['chest', 1 - t], ['neck', t]];
      } else if (name === 'anat' && p.y > ANAT_NECK.y0) {
        // the bare body's own neck (sculpt.js anat: to 1.56 m, under the head's): with the neck bone up it and the head's
        // under the skull, as the heads' necks are (the face's, ictHead.js ictSkin), not rigid with the chest (FEAT-307: it
        // came through the head's neck when he turned or nodded)
        const N = ANAT_NECK, k = 1 - sm01((Math.hypot(p.x, p.z - N.z) - N.r) / N.fade);
        const tN = sm01((p.y - N.y0) / N.rise) * k, tH = sm01((p.y - N.head) / N.headFade) * k;
        w = [['chest', 1 - tN], ['neck', tN - tH], ['head', tH]];
      } else {
        w = trunk(p.y);
        // (WP-RIGCLOSE: the trunk's skin round a shoulder within SKIN_SEAM.shoulder of the upper arm's line takes the arm's
        // weights as the arm's own skin there does, fading out over shoulderFade: the sculpted groups' border runs round the
        // shoulder anywhere from a quarter of the way down the upper arm to above it, and on it all chest met three quarters arm)
        const SS = SKIN_SEAM;
        if (lb && SS.shoulder > 0)
          for (let k = 0; k < 2; k++) {
            const u = segParam(p, A[k].S, A[k].E);
            const f = 1 - sm01((u.d - SS.shoulder) / Math.max(1e-4, SS.shoulderFade));
            if (!(f > 0) || u.t < -0.05) continue;
            const aw = armWeights(p, k ? 'L' : 'R', limbAlong(p, A[k].S, A[k].E, A[k].C));
            const m = new Map();
            for (const [b, x] of w) m.set(b, x * (1 - f));
            for (const [b, x] of aw) m.set(b, (m.get(b) ?? 0) + x * f);
            w = [...m];
            break;
          }
      }
    }
    w = w.filter((x) => x[1] > 1e-4).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const s = w.reduce((a, x) => a + x[1], 0) || 1;
    for (let k = 0; k < 4; k++) {
      SI[i * 4 + k] = w[k] ? BI[w[k][0]] : 0;
      SW[i * 4 + k] = w[k] ? w[k][1] / s : 0;
    }
  }
}
/**
 * The seams of a part's skin weights (WP-RIGCLOSE, FEAT-446 stage 3; human.rig.json tuning, group skinSeam): skinRange
 * weighs each vertex by its sculpted group and the bone segment nearest it, so where the group or the segment changes the
 * weights jump in one edge: the bare body's trunk (all hips) against its legs (all thigh) round the seat and the groin,
 * the left leg against the right at the crotch, the upper arm against the forearm in the elbow's crease, the arm against
 * the chest at the shoulder. Posed (a step, a run, a crouch) that one edge stretched up to 60 times: the legs looked
 * stitched on at the hips, the arm torn at the shoulder. jump: an edge whose two vertices' weights differ by more than
 * this (half their summed difference, 0..1) is a seam; band: the vertices within this of a seam (m, along the mesh's
 * edges) are smoothed; passes: each pass takes a band vertex halfway to its neighbours' mean (the rest stay as weighed);
 * mid: the legs' weights (the legs' mesh, the bare body's legs) blended from the right leg's to the left's over this either
 * side of the crotch's middle (m), not split at x = 0; crease: a limb's place along it blended between its two segments'
 * readings over this difference of their distances (m), not the nearer's alone (operator/rig.js limbAlong); shoulder,
 * shoulderFade: the trunk's skin within shoulder of an upper arm's line (m, past its start) weighted as the arm's own skin
 * there, fading out over shoulderFade further. elbow: an arm's skin from its upper arm's to its forearm's from t elbow[0] over
 * elbow[1] (t along the arm: 1 the elbow; armWeights).
 */
export const SKIN_SEAM = tuned('human#human', { jump: 0.25, band: 0.05, passes: 60, mid: 0.03, crease: 0.04, shoulder: 0.08, shoulderFade: 0.05, wrist: 0.02, wristR: 0.024, wristRFade: 0.01, tuck: 0.005, tuckLen: 0.03, tuckOff: 0.027, tuckKeep: 0.4, elbow: [0.72, 0.56] }, { group: 'skinSeam' });
/**
 * The parts whose seams are smoothed: the bare body (one closed mesh, no seams, pockets, pads or straps). Not the clothed
 * body and legs: their pockets, straps and boots' parts are pieces of their own in the mesh, and smoothed apart from the
 * cloth under them they came off it posed (a run's sleeve 30 → 73 times an edge, a crouch's legs 10 → 75); the hands keep
 * their digits' own (figureDetail.js), the face its neck's.
 */
const SEAM_PARTS = new Set(['anat']);
/** W's weights (SI, SW: four a vertex) smoothed across their seams over the mesh (pos, idx) in place (SKIN_SEAM). → how many vertices changed. */
export function smoothSkinSeams(W, pos, idx, o = SKIN_SEAM) {
  const { SI, SW } = W ?? {};
  const n = (pos?.length ?? 0) / 3;
  if (!SI || !SW || !idx?.length || !n || !(o.passes > 0) || !(o.band > 0)) return 0;
  // (the mesh's edges: each vertex's neighbours, packed)
  const deg = new Uint32Array(n + 1);
  for (let t = 0; t + 2 < idx.length; t += 3) for (let k = 0; k < 3; k++) (deg[idx[t + k]] += 2);
  const start = new Uint32Array(n + 1);
  for (let i = 0; i < n; i++) start[i + 1] = start[i] + deg[i];
  const nb = new Uint32Array(start[n]), fill = start.slice(0, n);
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    (nb[fill[a]++] = b), (nb[fill[a]++] = c), (nb[fill[b]++] = a), (nb[fill[b]++] = c), (nb[fill[c]++] = a), (nb[fill[c]++] = b);
  }
  const diff = (a, b) => {
    let s = 0;
    for (let k = 0; k < 4; k++) {
      const wa = SW[a * 4 + k];
      if (!(wa > 0)) continue;
      let wb = 0;
      for (let j = 0; j < 4; j++) if (SI[b * 4 + j] === SI[a * 4 + k]) wb += SW[b * 4 + j];
      s += Math.abs(wa - wb);
    }
    for (let k = 0; k < 4; k++) {
      const wb = SW[b * 4 + k];
      if (!(wb > 0)) continue;
      let wa = 0;
      for (let j = 0; j < 4; j++) if (SI[a * 4 + j] === SI[b * 4 + k]) wa += SW[a * 4 + j];
      if (!(wa > 0)) s += wb;
    }
    return s / 2;
  };
  // (the seams' vertices, then the band round them: the distance along the edges, a queue relaxing it)
  const dist = new Float32Array(n).fill(Infinity), queue = [];
  for (let i = 0; i < n; i++)
    for (let e = start[i]; e < start[i + 1]; e++) {
      const j = nb[e];
      if (j > i && diff(i, j) > o.jump) {
        if (dist[i]) (dist[i] = 0), queue.push(i);
        if (dist[j]) (dist[j] = 0), queue.push(j);
      }
    }
  if (!queue.length) return 0;
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q];
    for (let e = start[i]; e < start[i + 1]; e++) {
      const j = nb[e];
      const d = dist[i] + Math.hypot(pos[i * 3] - pos[j * 3], pos[i * 3 + 1] - pos[j * 3 + 1], pos[i * 3 + 2] - pos[j * 3 + 2]);
      if (d < dist[j] && d <= o.band) (dist[j] = d), queue.push(j);
    }
  }
  const band = [];
  for (let i = 0; i < n; i++) if (dist[i] <= o.band) band.push(i);
  // (each band vertex's weights over the bones the band has, dense; its neighbours outside the band are constant: summed
  // once; each neighbour once, however many triangles share the edge)
  const slot = new Int32Array(n).fill(-1);
  band.forEach((i, s) => (slot[i] = s));
  const boneK = new Int32Array(BONES.length).fill(-1), boneOf = [];
  const kOf = (bn) => (boneK[bn] < 0 ? ((boneK[bn] = boneOf.length), boneOf.push(bn), boneK[bn]) : boneK[bn]);
  for (const i of band)
    for (let e = start[i] - 1; e < start[i + 1]; e++) {
      const v = e < start[i] ? i : nb[e];
      for (let k = 0; k < 4; k++) if (SW[v * 4 + k] > 0) kOf(SI[v * 4 + k]);
    }
  const K = boneOf.length, B = band.length;
  let W0 = new Float32Array(B * K), W1 = new Float32Array(B * K);
  const ext = new Float32Array(B * K), cnt = new Float32Array(B), inner = [], innerAt = new Uint32Array(B + 1), seen = new Int32Array(n).fill(-1);
  for (let s = 0; s < B; s++) {
    const i = band[s];
    for (let k = 0; k < 4; k++) if (SW[i * 4 + k] > 0) W0[s * K + boneK[SI[i * 4 + k]]] += SW[i * 4 + k];
    innerAt[s] = inner.length;
    for (let e = start[i]; e < start[i + 1]; e++) {
      const j = nb[e];
      if (j === i || seen[j] === s) continue;
      seen[j] = s;
      cnt[s]++;
      if (slot[j] >= 0) inner.push(slot[j]);
      else for (let k = 0; k < 4; k++) if (SW[j * 4 + k] > 0) ext[s * K + boneK[SI[j * 4 + k]]] += SW[j * 4 + k];
    }
  }
  innerAt[B] = inner.length;
  const IN = Uint32Array.from(inner);
  for (let p = 0; p < o.passes; p++) {
    for (let s = 0; s < B; s++) {
      const m = cnt[s], o0 = s * K;
      if (!m) {
        for (let k = 0; k < K; k++) W1[o0 + k] = W0[o0 + k];
        continue;
      }
      const h = 0.5 / m;
      for (let k = 0; k < K; k++) W1[o0 + k] = 0.5 * W0[o0 + k] + h * ext[o0 + k];
      for (let q = innerAt[s]; q < innerAt[s + 1]; q++) {
        const o1 = IN[q] * K;
        for (let k = 0; k < K; k++) W1[o0 + k] += h * W0[o1 + k];
      }
    }
    [W0, W1] = [W1, W0];
  }
  // (back to four a vertex: the largest, summing to 1)
  const top = [];
  band.forEach((i, s) => {
    top.length = 0;
    for (let k = 0; k < K; k++) if (W0[s * K + k] > 1e-4) top.push([boneOf[k], W0[s * K + k]]);
    top.sort((x, y) => y[1] - x[1]);
    const k4 = top.slice(0, 4), sum = k4.reduce((a, x) => a + x[1], 0) || 1;
    for (let k = 0; k < 4; k++) (SI[i * 4 + k] = k4[k]?.[0] ?? 0), (SW[i * 4 + k] = k4[k] ? k4[k][1] / sum : 0);
  });
  return band.length;
}
function toFigure(F, d) {
  if (!F) return;
  const { pos, nrm } = d;
  const n = pos.length / 3;
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], a = nrm[i * 3], b = nrm[i * 3 + 1], c = nrm[i * 3 + 2];
    for (let k = 0; k < 3; k++) {
      pos[i * 3 + k] = F.o[k] + F.x[k] * x + F.y[k] * y + F.z[k] * z;
      nrm[i * 3 + k] = F.x[k] * a + F.y[k] * b + F.z[k] * c;
    }
  }
}
const SKIN_PARTS = new Set(['anat', 'body', 'legs', 'face', 'hands']);
/** (WP-SKIN8) What the ICT head's neck takes from the body at the chest's seam (operator/skinSeam.js): its normals, curvature and thinness (two a vertex), occlusion. */
const seamOf = (g) => ({ N: g.getAttribute('normal')?.array ?? null, curv: g.getAttribute('aCurv')?.itemSize === 2 ? g.getAttribute('aCurv').array : null, ao: g.getAttribute('aAO')?.array ?? null });
function geometryOf(d, off, skin, skinned = null) {
  if (off) for (let i = 0; i < d.pos.length; i += 3) for (let k = 0; k < 3; k++) d.pos[i + k] -= off.getComponent(k);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(d.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(d.nrm, 3));
  g.setAttribute('aId', new THREE.BufferAttribute(d.id, 1));
  g.setAttribute('aUV', new THREE.BufferAttribute(d.uv, 2));
  g.setAttribute('aAO', new THREE.BufferAttribute(d.ao, 1));
  g.setIndex(new THREE.BufferAttribute(d.idx, 1));
  // (WP-SCULPTCACHE: the curvature and the weights read back from this browser's cache when kept on an earlier open)
  const D = skin && d.idx.length ? skinDerived(d, skin, skinned) : null;
  // (WP-SKIN7, FEAT-341: his own meshes' skin its own curvature and thinness, not the fallback: operator/skinA6.js bakeSkin; once a sculpt)
  if (SKIN_PARTS.has(skin) && d.idx.length) g.setAttribute('aCurv', new THREE.BufferAttribute(D.curv, 2));
  if (skin) {
    const { SI, SW, G } = D?.W ?? skinned ?? skinWeights(skin, d.pos, d.lb);
    g.setAttribute('skinIndex', new THREE.BufferAttribute(SI, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(SW, 4));
    g.setAttribute('aG', new THREE.BufferAttribute(G, 2));
  }
  // (a garment's: how far each vertex is out from the bare body's skin: operator/sculptLayers.js reads his sculpt there)
  if (d.sk) g.userData.skinDepth = d.sk;
  if (d.partKey) GEO_PART.set(g, d.partKey);
  g.computeBoundingSphere();
  return g;
}
/**
 * A skinned part's curvature and thinness (bakeSkin) and its skin weights and regions (skinWeights): read back from this
 * browser's cache (operator/figureCache.js; WP-SCULPTCACHE, FEAT-453) when an earlier open kept them for the same inputs
 * (the part's arrays as they are now, the bare neck's numbers) and the same code, else built and kept. d.partKey: the part
 * and spacing (sculptParts), none: built, not kept. → { curv (null: no skin of its own), W: { SI, SW, G } }.
 */
let SKIN_V = null;
const skinVersion = () =>
  (SKIN_V ??= builderVersion('skin', 2, [skinWeights, skinStart, skinRange, segParam, limbAlong, armWeights, wristShare, CALM_HANDS.fingers, trunk, sm01, smoothSkinSeams, [...SEAM_PARTS], bakeSkin, vertexCurvature, bakeCurvature, bakeThin, SKIN_RULES.preIntegrated, SKIN_RULES.transmission, BONES, SC.ARMS, [...SKIN_PARTS]]));
const skinSlot = (d) => `skin|${skinVersion()}|${d.partKey}`;
/** A geometry made from a sculpted part → that part's key (name@spacing): bareFeet keeps its result under it. */
const GEO_PART = new WeakMap();
/**
 * The sculpt's code (its hash; a built page: the bake's, from the baked parts' index): what bareFeet's shrink-wrap onto
 * the bare body's skin (sculpt.js skinDepth) is of. Read once, while the first parts are read (sculptParts).
 */
let SCULPT_ID = null, SCULPT_ID_P = null;
const sculptId = () =>
  (SCULPT_ID_P ??= partCodeVersion('person')
    .then((v) => v ?? bakedIndex().then((I) => I?.parts?.[sculptPartKey('person', LOD.game.person)]?.code ?? null))
    .then((v) => (SCULPT_ID = v), () => null));
let FEET_V = null;
const feetSlot = (k) => (SCULPT_ID ? `feet|${(FEET_V ??= builderVersion('feet', 1, [bareFeet]))}.${SCULPT_ID}|${k}` : null);
/** The cache's entries a part's build may take (its skin; the legs' bare feet too). */
const derivedSlots = (d) => (d?.partKey ? [skinSlot(d), ...(d.n === 'legs' && feetSlot(d.partKey) ? [feetSlot(d.partKey)] : [])] : []);
/** The cache's entry for d skinned as skin (null: none kept, or other inputs); its inputs' hash noted on d for keeping. */
function skinTake(d, skin) {
  if (!d.partKey || !figureCacheOn()) return null;
  const t0 = nowMs();
  d.skinIn = inputHash([d.pos, d.nrm, d.idx, d.id, d.lb], skin + '|' + (skin === 'anat' ? JSON.stringify(ANAT_NECK) : '') + (SEAM_PARTS.has(skin) || skin === 'legs' || skin === 'body' ? JSON.stringify(SKIN_SEAM) : ''));
  const v = takeCached(skinSlot(d), d.skinIn);
  loadStat('figureCache', nowMs() - t0);
  return v;
}
function skinDerived(d, skin, skinned = null) {
  const own = SKIN_PARTS.has(skin);
  const hit = d.skinHit !== undefined ? d.skinHit : skinTake(d, skin);
  d.skinHit = undefined;
  if (hit && (!own || hit.curv)) {
    if (own) d.skinA6 = hit.curv;
    return { curv: own ? hit.curv : null, W: { SI: hit.SI, SW: hit.SW, G: hit.G } };
  }
  let curv = own ? d.skinA6 ?? null : null, W = skinned;
  if (own && !curv) {
    const t0 = nowMs();
    curv = d.skinA6 = bakeSkin(d.pos, d.nrm, d.idx, d.id);
    loadStat('skinA6', nowMs() - t0);
  }
  if (!W) {
    const t0 = nowMs();
    W = skinWeights(skin, d.pos, d.lb);
    loadStat('skinWeights', nowMs() - t0);
  }
  // (WP-RIGCLOSE: the weights' seams smoothed over the mesh: the bare body's legs no longer stitched on at the hips)
  if (SEAM_PARTS.has(skin)) {
    const t0 = nowMs();
    smoothSkinSeams(W, d.pos, d.idx);
    loadStat('skinSeams', nowMs() - t0);
  }
  if (d.skinIn) keepCached(skinSlot(d), d.skinIn, { curv, SI: W.SI, SW: W.SW, G: W.G });
  d.skinIn = undefined;
  return { curv, W };
}

/* ================= pose solver ================= */
const Z3 = () => [0, 0, 0];
const PACK_C = [0, 1.22, -0.245]; // the backpack's centre when worn
export function pose0() {
  return {
    hipsPos: Z3(), hips: Z3(), spine: Z3(), chest: Z3(), neck: Z3(), head: Z3(),
    thighR: Z3(), shinR: Z3(), footR: Z3(), thighL: Z3(), shinL: Z3(), footL: Z3(),
    aim: 0, recoil: 0, climb: 0, wOff: Z3(), wRot: Z3(), cw: 0, cButt: [-0.13, 1.33, 0.05], cDir: [0, 1, 0], cUp: [0, 0, -1], sling: 0,
    lT: Z3(), lG: 1, lH: 1, lPole: Z3(), rT: Z3(), rG: 1, rH: 1, rPole: Z3(), lMag: 0, lMagOff: Z3(), mag: 0, magFall: -1, magHide: 0,
    // hand targets in figure space (blended in by lW / rW), the backpack (its centre) and the drone
    // (lAl / rAl: a free hand turned so its fingers run on along its forearm, not bent at the wrist as in the bind's grip;
    // FEAT-495 WP-SCRIPTRUN2: a calm hand hanging at her side)
    // (lTw / rTw: WP-SCRIPTRUN3: that share of the aligned hand's twist about the forearm turned in the forearm, not all at the
    // wrist: the wrist's skin was wrung into a lump)
    lTW: Z3(), rTW: Z3(), lW: 0, rW: 0, lAl: 0, rAl: 0, lTw: 0, rTw: 0, bagP: PACK_C.slice(), bagR: Z3(), droneP: [0, 1.25, -0.25], droneR: Z3(),
    // the rifle slung across the back (the other diagonal from the carbine); the knife in the right
    // hand: kW turns the hand so the blade points along kDir with its edge towards kEdge (chest
    // space), and the right-hand target becomes the knife's grip instead of the wrist
    sling2: 0, kW: 0, kDir: [0, 0, 1], kEdge: [0, -1, 0],
    // the weapon's handling (ai/weapons.js, WEAPON_STYLE): where on it each hand grips (rifle-local
    // offsets from the rifle's own grips: x along the barrel, y up), and how it is aimed (aOff: the
    // aimed weapon moved, chest space; aYaw: turned, for a stance more square to the target; aPitch:
    // the muzzle raised, as from the hip)
    lGo: Z3(), rGo: Z3(), aOff: Z3(), aYaw: 0, aPitch: 0,
    // the feet on points (figure space, the ankle; blended in by lFW / rFW: the leg solved to it,
    // the sole level), the knee towards lKnee / rKnee (a figure-space direction; zero: forward)
    lFT: Z3(), rFT: Z3(), lFW: 0, rFW: 0, lKnee: Z3(), rKnee: Z3(),
  };
}
function lerpPose(a, b, t) {
  const o = {};
  for (const k in a) o[k] = Array.isArray(a[k]) ? a[k].map((v, i) => v + (b[k][i] - v) * t) : a[k] + (b[k] - a[k]) * t;
  return o;
}
function keyed(K, t) {
  let i = 0;
  while (i < K.length - 2 && t > K[i + 1][0]) i++;
  const a = K[i], b = K[i + 1];
  return lerpPose(a[1], b[1], sm01((t - a[0]) / (b[0] - a[0])));
}
const R0q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V3(P.R.x), V3(P.R.y), V3(P.R.z)));
function frameQuat(dir, upHint) {
  const x = dir.clone().normalize();
  const y = upHint.clone().sub(x.clone().multiplyScalar(x.dot(upHint))).normalize();
  const z = new THREE.Vector3().crossVectors(x, y);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)).multiply(R0q.clone().invert());
}
const AIM_YAW = 0.8;
const AIM_BUTT = new THREE.Vector3(-0.15, 1.43, 0.1);
const SL_DIR = new THREE.Vector3(-0.45, 0.89, 0).normalize();
const SL_UP = new THREE.Vector3(0.89, 0.45, 0);
const SL_BUTT = new THREE.Vector3(0.2, 0.97, -0.375);
// the rifle on the back for the knife or the carbine: butt low on the right, muzzle up over the
// left shoulder, just outside the carbine (which crosses it the other way)
const SL2_DIR = new THREE.Vector3(0.45, 0.89, 0).normalize();
const SL2_UP = new THREE.Vector3(-0.89, 0.45, 0);
const SL2_BUTT = new THREE.Vector3(-0.2, 0.97, -0.435);
// the knife in the fist: held like the pistol grip, the blade out of the top of the fist (the
// grip's axis upwards), the edge where the fingers are
const K_B0 = rl2w(0.343, 0.939, 0);
const K_E0 = rl2w(0.939, -0.343, 0);
const K_GRIP = V3(P.rw(P.pg.c));
const K_G0 = K_GRIP.clone().sub(V3(P.WR));
const KQ0i = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(K_B0, K_E0, K_B0.clone().cross(K_E0))).invert();
/** The hand rotation (chest space) that points the blade along dir with the edge towards edge. */
function knifeQuat(dir, edge) {
  const x = dir.clone().normalize();
  const y = edge.clone().addScaledVector(x, -x.dot(edge)).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y))).multiply(KQ0i);
}
const POLE = { R:[V3([-1, -0.45, -0.35]), V3([-1, -0.7, -0.1])], L: [V3([1, -0.5, -0.25]), V3([0.5, -1, 0])] };
const REL = [0, -0.14, 0.06];
function ikV(S, H, a, b, pole) {
  const dir = H.clone().sub(S);
  const d = Math.min(dir.length(), a + b - 1e-3);
  dir.normalize();
  const c = (a * a + d * d - b * b) / (2 * a * d), s = Math.sqrt(Math.max(0, 1 - c * c));
  const pp = pole.clone().sub(dir.clone().multiplyScalar(pole.dot(dir))).normalize();
  return S.clone().addScaledVector(dir, a * c).addScaledVector(pp, a * s);
}
const eq = (e) => new THREE.Quaternion().setFromEuler(new THREE.Euler(e[0], e[1], e[2], 'XYZ'));
/** A pose (joint angles, rifle placement, hand targets) to bone rotations and positions. */
export function solve(ps) {
  const out = {};
  for (const k of ['hips', 'spine', 'chest', 'neck', 'head', 'thighR', 'shinR', 'footR', 'thighL', 'shinL', 'footL']) out[k] = eq(ps[k]);
  out.hipsPos = REST.hips.clone().add(V3(ps.hipsPos));
  const B = REST.weapon;
  const q = eq(ps.wRot);
  const b = B.clone().add(V3(ps.wOff));
  if (ps.aim > 0) {
    const dir = new THREE.Vector3(Math.sin(AIM_YAW + ps.aYaw), -0.03, Math.cos(AIM_YAW + ps.aYaw)).normalize();
    const side = new THREE.Vector3().crossVectors(dir, UP).normalize();
    // recoil (ai/recoil.js): the muzzle's climb (rad), the kick back into the shoulder (recoil: 1 a rifle round's)
    const qA = new THREE.Quaternion().setFromAxisAngle(side, ps.climb + ps.aPitch).multiply(frameQuat(dir, UP));
    const bA = AIM_BUTT.clone().add(V3(ps.wOff)).add(V3(ps.aOff)).addScaledVector(dir, -0.028 * ps.recoil);
    q.slerp(qA, ps.aim);
    b.lerp(bA, ps.aim);
  }
  if (ps.cw > 0) {
    q.slerp(frameQuat(V3(ps.cDir), V3(ps.cUp)), ps.cw);
    b.lerp(V3(ps.cButt).add(V3(ps.wOff)), ps.cw);
  }
  if (ps.sling > 0) {
    q.slerp(frameQuat(SL_DIR, SL_UP), ps.sling);
    b.lerp(SL_BUTT, ps.sling);
  }
  if (ps.sling2 > 0) {
    q.slerp(frameQuat(SL2_DIR, SL2_UP), ps.sling2);
    b.lerp(SL2_BUTT, ps.sling2);
  }
  out.weapon = q;
  out.weaponPos = b.clone().sub(REST.chest);
  const toW = (v) => b.clone().add(v.clone().sub(B).applyQuaternion(q));
  const FGo = FG0.clone().sub(REST.handL);
  const magGrab = toW(MGRAB).sub(FGo.clone().applyQuaternion(q));
  // where the chest is (figure space), to turn figure-space hand targets into chest space
  const M = new THREE.Matrix4().compose(out.hipsPos ?? REST.hips.clone().add(V3(ps.hipsPos)), out.hips, new THREE.Vector3(1, 1, 1))
    .multiply(new THREE.Matrix4().compose(REST.spine.clone().sub(REST.hips), out.spine, new THREE.Vector3(1, 1, 1)))
    .multiply(new THREE.Matrix4().compose(REST.chest.clone().sub(REST.spine), out.chest, new THREE.Vector3(1, 1, 1)));
  const Mi = M.clone().invert();
  const toChest = (v) => v.clone().applyMatrix4(Mi).add(REST.chest);
  const hand = {};
  out.reach = {};
  for (const s of ['R', 'L']) {
    const l = s.toLowerCase();
    const S = REST['upperArm' + s], E0 = REST['foreArm' + s], W0 = REST['hand' + s];
    // the wrist where it is on the weapon (moved along it by the weapon's grip: lGo / rGo)
    const go = ps[l + 'Go'];
    const Wg = toW(go[0] || go[1] || go[2] ? W0.clone().add(rl2w(go[0], go[1], go[2])) : W0);
    const T = V3(ps[l + 'T']);
    if (s === 'L' && ps.lMag > 0) T.lerp(magGrab.clone().add(V3(ps.lMagOff)), ps.lMag);
    if (ps[l + 'W'] > 0) T.lerp(toChest(V3(ps[l + 'TW'])), ps[l + 'W']);
    // the knife hand: turned to the blade's direction, the target is where the grip goes
    const qK = s === 'R' && ps.kW > 0 ? knifeQuat(V3(ps.kDir), V3(ps.kEdge)) : null;
    if (qK) T.addScaledVector(K_G0.clone().applyQuaternion(qK), -ps.kW);
    const Wt = T.lerp(Wg, ps[l + 'G']);
    const cp = V3(ps[l + 'Pole']);
    const pole = cp.lengthSq() > 1e-6 ? cp : POLE[s][0].clone().lerp(POLE[s][1], ps.aim);
    const E1 = ikV(S, Wt, 0.29, 0.27, pole);
    // (how far short of its target the hand falls, the arm at full stretch: 0 when it gets there)
    out.reach[s] = Math.max(0, Wt.distanceTo(S) - 0.56);
    const qU = new THREE.Quaternion().setFromUnitVectors(E0.clone().sub(S).normalize(), E1.clone().sub(S).normalize());
    const qF = new THREE.Quaternion().setFromUnitVectors(W0.clone().sub(E0).normalize(), Wt.clone().sub(E1).normalize().applyQuaternion(qU.clone().invert()));
    const qArm = qU.clone().multiply(qF);
    const qHW = qArm.clone().slerp(q, ps[l + 'H']);
    // (a free hand along its forearm: the bind's fingers, bent at the wrist round its rifle's grip, turned onto its line)
    if (ps[l + 'Al'] > 0) {
      const fd = V3(CALM_HANDS.fingers[s]).applyQuaternion(qHW).normalize();
      const along = Wt.clone().sub(E1).normalize();
      const qA = new THREE.Quaternion().setFromUnitVectors(fd, along);
      // (and turned about that line so its palm faces her thigh: its knuckles' line, ring to index, forward)
      const kn = V3(CALM_HANDS.knuckles[s]).applyQuaternion(qHW).applyQuaternion(qA);
      const fw = V3([0, 0, 1]);
      kn.addScaledVector(along, -kn.dot(along));
      fw.addScaledVector(along, -fw.dot(along));
      if (kn.lengthSq() > 1e-8 && fw.lengthSq() > 1e-8) qA.premultiply(new THREE.Quaternion().setFromUnitVectors(kn.normalize(), fw.normalize()));
      qHW.premultiply(new THREE.Quaternion().slerp(qA, ps[l + 'Al']));
    }
    if (qK) qHW.slerp(qK, ps.kW);
    // (WP-SCRIPTRUN3: a share lTw / rTw of the hand's twist about the forearm's own line given to the forearm (the radius turns
    // the hand), the hand where it was: the wrist turned by the rest alone)
    let qFo = qF;
    if (ps[l + 'Tw'] > 0) {
      const loc = qArm.clone().invert().multiply(qHW), a = W0.clone().sub(E0).normalize(), d = a.x * loc.x + a.y * loc.y + a.z * loc.z;
      const tw = new THREE.Quaternion(a.x * d, a.y * d, a.z * d, loc.w).normalize();
      qFo = qF.clone().multiply(new THREE.Quaternion().slerp(tw, ps[l + 'Tw']));
    }
    out['upperArm' + s] = qU;
    out['foreArm' + s] = qFo;
    out['hand' + s] = qU.clone().multiply(qFo).invert().multiply(qHW);
    hand[s] = { pos: E1.clone().add(W0.clone().sub(E0).applyQuaternion(qArm)), q: qHW };
  }
  const qi = q.clone().invert();
  const mp = MGRAB.clone().sub(B);
  const mq = new THREE.Quaternion();
  if (ps.mag > 0) {
    let wp, wq;
    if (ps.magFall >= 0) {
      wp = magGrab.clone().add(V3(REL)).add(FGo.clone().applyQuaternion(q));
      wp.y -= 4.9 * ps.magFall * ps.magFall;
      wq = q.clone();
    } else {
      wp = hand.L.pos.clone().add(FGo.clone().applyQuaternion(hand.L.q));
      wq = hand.L.q.clone();
    }
    mp.lerp(wp.sub(b).applyQuaternion(qi), ps.mag);
    mq.slerp(qi.clone().multiply(wq), ps.mag);
  }
  out.mag = mq;
  out.magPos = mp;
  const sc = Math.max(1e-3, 1 - ps.magHide);
  out.magScale = new THREE.Vector3(sc, sc, sc);
  out.hipsPos = REST.hips.clone().add(V3(ps.hipsPos));
  if (ps.lFW > 0 || ps.rFW > 0) legIK(ps, out);
  const bq = eq(ps.bagR);
  out.bag = bq;
  out.bagPos = V3(ps.bagP).sub(V3(PACK_C).sub(REST.chest).applyQuaternion(bq));
  out.drone = eq(ps.droneR);
  out.dronePos = V3(ps.droneP);
  return out;
}
/**
 * The feet on their points (pose lFT / rFT at weights lFW / rFW, figure space, the ankle): each leg
 * solved as two bones from the hip to it (the knee towards lKnee / rKnee, else forward and a little
 * out), the foot turned level (its sole flat on what it stands on); blended with the leg's own
 * angles by the weight. A target out of reach: the leg straight towards it.
 */
const _ONE = new THREE.Vector3(1, 1, 1);
function legIK(ps, out) {
  const Mi = new THREE.Matrix4().compose(out.hipsPos, out.hips, _ONE).invert();
  const qhi = out.hips.clone().invert();
  for (const s of ['L', 'R']) {
    const l = s.toLowerCase(), w = Math.min(1, ps[l + 'FW']);
    if (!(w > 0)) continue;
    const S = REST['thigh' + s], K0 = REST['shin' + s], A0 = REST['foot' + s];
    // (the target in the hips' rest frame, as the hands' are put in the chest's)
    const T = V3(ps[l + 'FT']).applyMatrix4(Mi).add(REST.hips);
    const kp = V3(ps[l + 'Knee']);
    if (kp.lengthSq() < 1e-6) kp.set(s === 'L' ? 0.15 : -0.15, 0, 1);
    kp.applyQuaternion(qhi);
    const E1 = ikV(S, T, S.distanceTo(K0), K0.distanceTo(A0), kp);
    const qU = new THREE.Quaternion().setFromUnitVectors(K0.clone().sub(S).normalize(), E1.clone().sub(S).normalize());
    const qF = new THREE.Quaternion().setFromUnitVectors(A0.clone().sub(K0).normalize(), T.clone().sub(E1).normalize().applyQuaternion(qU.clone().invert()));
    const qFoot = out.hips.clone().multiply(qU).multiply(qF).invert();
    out['thigh' + s].slerp(qU, w);
    out['shin' + s].slerp(qF, w);
    out['foot' + s].slerp(qFoot, w);
  }
}
const QB = ['hips', 'spine', 'chest', 'neck', 'head', 'upperArmR', 'foreArmR', 'handR', 'upperArmL', 'foreArmL', 'handL', 'weapon', 'mag', 'thighR', 'shinR', 'footR', 'thighL', 'shinL', 'footL', 'bag', 'drone'];
function makeClip(name, dur, fn) {
  const n = Math.max(2, Math.round(dur * 30) + 1);
  const times = [], q = {}, hp = [], wp = [], mp = [], ms = [], bp = [], dp = [];
  QB.forEach((b) => (q[b] = []));
  for (let i = 0; i < n; i++) {
    const t = (i / (n - 1)) * dur;
    times.push(t);
    const s = solve(fn(t, t / dur));
    QB.forEach((b) => q[b].push(s[b].x, s[b].y, s[b].z, s[b].w));
    hp.push(...s.hipsPos.toArray());
    wp.push(...s.weaponPos.toArray());
    mp.push(...s.magPos.toArray());
    ms.push(...s.magScale.toArray());
    bp.push(...s.bagPos.toArray());
    dp.push(...s.dronePos.toArray());
  }
  const tr = QB.map((b) => new THREE.QuaternionKeyframeTrack(b + '.quaternion', times, q[b]));
  tr.push(new THREE.VectorKeyframeTrack('hips.position', times, hp), new THREE.VectorKeyframeTrack('weapon.position', times, wp),
    new THREE.VectorKeyframeTrack('mag.position', times, mp), new THREE.VectorKeyframeTrack('mag.scale', times, ms),
    new THREE.VectorKeyframeTrack('bag.position', times, bp), new THREE.VectorKeyframeTrack('drone.position', times, dp));
  return new THREE.AnimationClip(name, dur, tr);
}

/* ================= clip library ================= */
const env = (t, a, b, c, d) => (t < a || t > d ? 0 : t < b ? sm01((t - a) / (b - a)) : t < c ? 1 : 1 - sm01((t - c) / (d - c)));
const lerpA = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
function pathK(K, u) {
  let i = 0;
  while (i < K.length - 2 && u > K[i + 1][0]) i++;
  const a = K[i], b = K[i + 1];
  return lerpA(a[1], b[1], sm01((u - a[0]) / (b[0] - a[0])));
}
function stance(p) {
  p.thighR = [0.12, 0, -0.05]; p.thighL = [-0.12, 0, 0.05]; p.shinR = [0.12, 0, 0]; p.shinL = [0.16, 0, 0]; p.footR = [-0.2, 0, 0]; p.hipsPos = [0, -0.02, 0];
  return p;
}
/**
 * The knee's bend in the walk and run, phased after the thigh's swing (rad; FEAT-340): bent most in the swing, the
 * leg coming forward, straight from the heel's strike through the stance, the foot going back under him. At 0 (as it
 * was) the knee bent while the planted leg swept back and the foot went forward along the ground (2.5 m/s of slide
 * walking, 9 running): the foot locking found no stance to hold. human.rig.json's tuning, group gait.
 */
export const GAIT = tuned('human#human', { walkKnee: 2.67, runKnee: 2.51 }, { group: 'gait' });
function walkLegs(p, f, amp, knee = 0.62) {
  for (const [s, o] of [['R', 0], ['L', Math.PI]]) {
    const g = f + o;
    p['thigh' + s] = [-amp * sin(g), 0, 0];
    p['shin' + s] = [0.12 + knee * Math.pow(mx0(-cos(g - GAIT.walkKnee)), 1.4), 0, 0];
    p['foot' + s] = [-0.5 * (p['thigh' + s][0] + p['shin' + s][0]) + 0.1 * sin(g), 0, 0];
  }
  p.hipsPos = [0, -0.025 * Math.pow(sin(f), 2), 0];
  p.hips = [0, 0.08 * sin(f), 0.03 * cos(f)];
  return p;
}
function crouchLegs(p) {
  p.hipsPos = [0, -0.36, -0.08]; p.thighR = [-1.1, 0, -0.12]; p.thighL = [-1.1, 0, 0.12]; p.shinR = [1.9, 0, 0]; p.shinL = [1.9, 0, 0];
  p.footR = [-0.8, 0, 0]; p.footL = [-0.8, 0, 0]; p.spine = [0.25, 0, 0]; p.head = [-0.22, 0, 0];
  return p;
}
/** On one knee (the right knee down, the left foot planted ahead): the overwatch at a rope's foot, the men waiting at the top (ai/ropeTeam.js). */
function kneelLegs(p) {
  p.hipsPos = [0, -0.45, 0]; p.thighR = [0.05, 0, -0.05]; p.shinR = [1.5, 0, 0]; p.footR = [-0.1, 0, 0];
  p.thighL = [-1.45, 0, 0.08]; p.shinL = [1.45, 0, 0]; p.footL = [0, 0, 0]; p.spine = [0.1, 0, 0]; p.head = [-0.08, 0, 0];
  return p;
}
function prone(p) {
  p.hips = [1.45, 0, 0]; p.hipsPos = [0, -0.82, 0]; p.spine = [-0.05, 0, 0]; p.neck = [-0.3, 0, 0]; p.head = [-1.05, 0, 0];
  p.thighR = [-0.05, 0, -0.25]; p.thighL = [-0.05, 0, 0.25]; p.shinR = [0.1, 0, 0]; p.shinL = [0.1, 0, 0]; p.footR = [0.5, 0, 0]; p.footL = [0.5, 0, 0];
  // the rifle at the shoulder, along the ground ahead (chest-local +y is forward, -z is up when prone)
  p.cw = 1; p.cButt = [-0.13, 1.3, -0.03]; p.cDir = [0.06, 1, 0.02]; p.cUp = [0, 0, -1]; p.rPole = [-1, 0, 0.6]; p.lPole = [1, 0, 0.6];
  return p;
}
function aimUpper(p, w) {
  p.aim = w; p.spine[1] += -0.35 * w; p.chest[1] += -0.45 * w; p.neck[1] += 0.2 * w; p.head[1] += 0.58 * w; p.head[0] += 0.1 * w;
  return p;
}
function burst(t) {
  let r = 0;
  for (const ts of [0, 0.12, 0.24]) if (t >= ts) r = Math.max(r, Math.exp(-(t - ts) / 0.035));
  return r;
}

/* ---------- in a boat (sim/boatCrew.js) ---------- */
/**
 * Seated on a low thwart (its top sim/boatCrew.js SIT_DROP = 0.24 m over his feet, on the
 * floorboards): the hips down to ~0.32 m, the thighs rising to the knees, the shins down to the
 * boards. push 0..1: the legs driving (straighter), as a rower's do through the stroke.
 */
function thwartLegs(p, push = 0) {
  p.hipsPos = [0, -0.65, -0.02];
  p.thighR = [-1.92 + 0.18 * push, 0, -0.08]; p.thighL = [-1.92 + 0.18 * push, 0, 0.08];
  p.shinR = [1.41 - 0.3 * push, 0, 0]; p.shinL = [1.41 - 0.3 * push, 0, 0];
  p.footR = [0.5 + 0.1 * push, 0, 0]; p.footL = [0.5 + 0.1 * push, 0, 0];
  return p;
}
/** Both hands off the weapon (slung on his back), to figure-space targets. */
function freeHands(p, l, r, lp = [1, -0.6, -0.5], rp = [-1, -0.6, -0.5]) {
  p.sling = 1; p.lG = 0; p.rG = 0; p.lH = 0; p.rH = 0; p.lW = 1; p.rW = 1;
  p.lTW = l; p.rTW = r; p.lPole = lp; p.rPole = rp;
  return p;
}
/** The boat clips that hold no weapon (it is slung: both hands at work). */
export const BOAT_WORK = { boatRow: 1, boatPaddle: 1, boatHelm: 1, boatHike: 1, boatSit: 1 };
/** The fraction of a rowing stroke spent in the drive (sim/boats.js OARS.drive). */
export const ROW_DRIVE = 0.42;
/**
 * A boat clip's pose at u (0..1: the boat's phase, see sim/boatCrew.js; t: the clip's seconds).
 *   boatRow     u the stroke: the catch at 0 (leaning to the stern he faces, arms out), the drive to
 *               ROW_DRIVE (legs and back, then the arms: the handles to his chest, leaning back), the
 *               recovery (hands away first, then the body swings forward)
 *   boatPaddle  0..0.5 a stroke on his left, 0.5..1 on his right: the lower hand on the shaft over
 *               the side, the top hand on the grip, the body turned into it
 *   boatHelm    the tiller's end across him (u 0.5 amidships; 0 / 1: 0.4 m to his right / left)
 *   boatHike    u 0.5 upright; to 0 / 1 leaning out over his right / left side
 */
export function boatClipPose(name, u, t = 0) {
  const p = pose0(), f = TAU * u;
  if (name === 'boatRow') {
    const D = ROW_DRIVE;
    let lean, z, y, push;
    if (u < D) {
      const s = u / D;
      // the back and legs first, the arms finishing it
      lean = 0.5 - 0.85 * sm01(s * 1.25);
      z = 0.66 - 0.68 * sm01((s - 0.2) / 0.8) - 0.08 * sm01(s / 0.4);
      y = 0.6 + 0.05 * sin(Math.PI * s);
      push = sin(Math.PI * Math.min(1, s * 1.3));
    } else {
      const s = (u - D) / (1 - D);
      // the hands away, then the body swinging forward over them
      z = -0.1 + 0.76 * sm01(s / 0.45);
      lean = -0.35 + 0.85 * sm01((s - 0.2) / 0.8);
      y = 0.54 + 0.06 * sm01((s - 0.8) / 0.2);
      push = 0;
    }
    thwartLegs(p, push);
    p.spine = [0.6 * lean, 0, 0]; p.chest = [0.4 * lean, 0, 0]; p.head = [-0.7 * lean, 0, 0];
    return freeHands(p, [0.17, y, z], [-0.17, y, z]);
  }
  if (name === 'boatPaddle') {
    const side = u < 0.5 ? 1 : -1; // (his left: +x)
    const s = u < 0.5 ? 2 * u : 2 * u - 1;
    let low, top, turn;
    if (s < 0.5) {
      const q = sm01(s / 0.5);
      low = [side * 0.34, 0.5, 0.5 - 0.75 * q];
      top = [side * 0.04, 0.95, 0.38 - 0.5 * q];
      turn = side * (0.35 - 0.6 * q);
    } else {
      const q = sm01((s - 0.5) / 0.5);
      low = [side * 0.34, 0.62, -0.25 + 0.75 * q];
      top = [side * 0.04, 0.9, -0.12 + 0.5 * q];
      turn = side * (-0.25 + 0.6 * q);
    }
    thwartLegs(p);
    p.spine = [0.3, 0.6 * turn, 0]; p.chest = [0.1, 0.4 * turn, 0]; p.head = [-0.35, -0.8 * turn, 0];
    // (the lower hand is the one on his paddling side)
    return side > 0 ? freeHands(p, low, top, [1, -0.6, -0.3], [-0.6, 0.2, -0.6]) : freeHands(p, top, low, [0.6, 0.2, -0.6], [-1, -0.6, -0.3]);
  }
  if (name === 'boatHelm') {
    const x = (u - 0.5) * 0.8;
    thwartLegs(p);
    p.spine = [0.1, -0.12, 0]; p.head = [-0.1, 0.12, 0];
    return freeHands(p, [0.14, 0.52, 0.32], [-0.22 + x, 0.6, -0.12], [1, -0.6, -0.5], [-1, -0.5, -0.4]);
  }
  if (name === 'boatHike') {
    const L = (u - 0.5) * 2; // (+: out over his left side)
    thwartLegs(p);
    p.thighR[0] += 0.15; p.thighL[0] += 0.15;
    p.hips = [0, 0, -0.35 * L]; p.spine = [0.05, 0, -0.35 * L]; p.chest = [0, 0, -0.2 * L]; p.head = [0, 0, 0.45 * L];
    return freeHands(p, [0.18 + 0.32 * L, 0.6, 0.34], [-0.18 + 0.32 * L, 0.62, 0.28]);
  }
  if (name === 'boatSit') {
    thwartLegs(p);
    p.spine = [0.15, 0.08 * sin(f), 0]; p.head = [-0.08 + 0.04 * sin(2 * f), 0.4 * sin(f) + 0.1 * sin(3 * f), 0];
    return freeHands(p, [0.13, 0.52, 0.34], [-0.13, 0.52, 0.34]);
  }
  // sitAim, sitShoot: up with the weapon, seated; a burst
  thwartLegs(p);
  aimUpper(p, 1);
  p.spine[1] += 0.05 * sin(f); p.chest[1] += 0.04 * sin(f); p.wOff = [0.003 * sin(f), 0.003 * sin(2 * f), 0];
  if (name === 'sitShoot') {
    const r = burst(t);
    p.recoil = r; p.chest[0] -= 0.03 * r; p.head[0] -= 0.02 * r;
  }
  return p;
}

/* ---------- in a car (sim/cars.js placeAboard) ---------- */
/**
 * The steering wheel in the driver's figure space (+z ahead of him, +x his left, his feet at 0):
 * its centre, the rim's radius, the column's tilt (rad: its rim leans away from him at the top).
 * render/cars.js draws it at the same place in the car (its seat + this).
 */
export const CAR_WHEEL = { c: [0, 0.8, 0.35], r: 0.185, tilt: 0.44 };
/** The hands hold on round the rim this far (rad) from 9 and 3; turned further, they go hand over hand (they stay, the wheel turns on under them). */
export const WHEEL_HOLD = 1.75;
/** A point on the steering wheel's rim (figure space) at phi (rad from 12 o'clock, + towards his left). */
export function wheelRim(phi, out = [0, 0, 0]) {
  const { c, r, tilt } = CAR_WHEEL;
  const a = sin(phi) * r, b = cos(phi) * r;
  out[0] = c[0] + a;
  out[1] = c[1] + b * cos(tilt);
  out[2] = c[2] + b * sin(tilt);
  return out;
}
/** His hands on the wheel turned theta (rad, + left: anticlockwise as he sees it): { l, r, theta (where they hold) }. */
export function wheelHands(theta) {
  const th = Math.max(-WHEEL_HOLD, Math.min(WHEEL_HOLD, theta));
  return { l: wheelRim(Math.PI / 2 + th), r: wheelRim(-Math.PI / 2 + th), theta: th };
}
/** Leaning back against the seat back (rad: his spine back, his head forward again to look level; a low roof clears his head). */
const RECLINE = 0.3;
/** Seated in a car seat: the hips low on the cushion, the knees up a little (clear under the wheel), the feet forward on the footwell floor. */
function carSeatLegs(p) {
  p.hipsPos = [0, -0.52, -0.06];
  p.thighR = [-1.78, 0, -0.1]; p.thighL = [-1.78, 0, 0.1];
  p.shinR = [0.98, 0, 0]; p.shinL = [0.98, 0, 0];
  p.footR = [0.83, 0, 0]; p.footL = [0.83, 0, 0];
  return p;
}
/**
 * A car clip's pose at u (0..1: OperatorFigure.setPhase).
 *   carDrive   u the steering wheel's angle (sim/carPhysics.js wheelPhase: 0.5 straight ahead,
 *              ± WHEEL_PHASE_RANGE rad at the ends): both hands on the rim where it has turned
 *              (wheelHands), the head into the turn; the weapon slung
 *   carSit     a passenger: hands on his thighs, looking about (its clock)
 */
export function carClipPose(name, u) {
  const p = carSeatLegs(pose0());
  if (name === 'carDrive') {
    const th = (u - 0.5) * 2 * WHEEL_PHASE_RANGE;
    const { l, r } = wheelHands(th);
    const look = Math.max(-1, Math.min(1, th / 4));
    p.spine = [-RECLINE, 0.05 * look, 0]; p.chest = [0.04, 0, 0]; p.head = [0.5 * RECLINE, 0.35 * look, 0];
    return freeHands(p, l, r, [1, -0.7, -0.2], [-1, -0.7, -0.2]);
  }
  const f = TAU * u;
  p.spine = [-RECLINE, 0, 0]; p.head = [0.5 * RECLINE + 0.04 * sin(2 * f), 0.45 * sin(f) + 0.1 * sin(3 * f), 0];
  return freeHands(p, [0.15, 0.58, 0.3], [-0.15, 0.58, 0.3]);
}
/**
 * Getting into a car (sim/occupants.js: u 0..1 over the whole of it, the sim holding the phase):
 * standing at the door facing it, his right hand goes out to the handle (to ~0.23), pulls it and
 * swings the door open towards him (to ~0.49), then he turns and lowers himself into the seat, the
 * legs swinging in, the hands to his thighs (to 1).
 */
export function carEnterPose(u) {
  const stand = pose0();
  const sit = carSeatLegs(pose0());
  // (the sit: he ducks, the knees bent and the head down, at the door while sim/occupants.js holds him
  // there (its SIT_DUCK), then goes in under the door frame and down onto the seat, straightening up)
  const s = Math.max(0, (u - 0.49) / 0.51);
  const k = sm01(s / 0.55);
  const duck = Math.sin(Math.PI * Math.min(1, s));
  const p = lerpPose(stand, sit, k);
  p.spine = [0.08 * (1 - k) - RECLINE * k + 0.45 * duck, 0, 0];
  p.chest = [0.15 * duck, 0, 0];
  p.head = [0.12 * (1 - k) + (RECLINE - 0.06) * k + 0.3 * duck, 0, 0];
  const handle = [-0.12, 1.02, 0.5], pulled = [-0.5, 1.0, 0.18], thighR = [-0.15, 0.58, 0.3], thighL = [0.15, 0.58, 0.3];
  const lerp3 = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  let r;
  if (u < 0.23) r = lerp3([-0.25, 0.85, 0.1], handle, sm01(u / 0.23));
  else if (u < 0.49) r = lerp3(handle, pulled, sm01((u - 0.23) / 0.26));
  else r = lerp3(pulled, thighR, k);
  const l = lerp3([0.25, 0.85, 0.05], thighL, k);
  return freeHands(p, l, r, [1, -0.6, -0.3], [-1, -0.6, -0.3]);
}
/** In the seat, the door pulled shut: his left hand out to its inside handle and in (u 0..1). */
export function carDoorClosePose(u) {
  const p = carSeatLegs(pose0());
  p.spine = [-RECLINE, 0.25 * Math.sin(Math.PI * u), 0];
  p.head = [RECLINE - 0.06, 0.4 * Math.sin(Math.PI * Math.min(1, u * 1.3)), 0];
  const out = [0.6, 0.85, 0.25], shut = [0.3, 0.8, 0.3], thigh = [0.15, 0.58, 0.3];
  const lerp3 = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const l = u < 0.35 ? lerp3(thigh, out, sm01(u / 0.35)) : u < 0.75 ? lerp3(out, shut, sm01((u - 0.35) / 0.4)) : lerp3(shut, thigh, sm01((u - 0.75) / 0.25));
  return freeHands(p, l, [-0.15, 0.58, 0.3]);
}
/**
 * Getting out of a car (sim/occupants.js exitSequence, u 0..1 over all of it, the sim holding the
 * phase): seated, his left hand to the inside handle and the door pushed open (to EXIT_U.open),
 * the legs swung out, ducking under the frame and up onto his feet (to EXIT_U.out), then, turned
 * back to it, his hand on the door and a push to shut it (to 1).
 */
export const EXIT_U = { open: 0.25, out: 0.71 };
export function carExitPose(u) {
  const stand = pose0();
  const sit = carSeatLegs(pose0());
  const lerp3 = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const thighR = [-0.15, 0.58, 0.3], thighL = [0.15, 0.58, 0.3];
  if (u < EXIT_U.open) {
    const s = u / EXIT_U.open;
    sit.spine = [-RECLINE + 0.15 * sm01(s), 0.2 * Math.sin(Math.PI * s), 0];
    sit.head = [RECLINE - 0.06, 0.35 * sm01(s / 0.5), 0];
    const handle = [0.55, 0.85, 0.3], pushed = [0.78, 0.86, 0.42];
    const l = s < 0.45 ? lerp3(thighL, handle, sm01(s / 0.45)) : lerp3(handle, pushed, sm01((s - 0.45) / 0.55));
    return freeHands(sit, l, thighR);
  }
  if (u < EXIT_U.out) {
    // (the sit backwards: the legs out, the duck under the frame, up)
    const s = (u - EXIT_U.open) / (EXIT_U.out - EXIT_U.open);
    const k = sm01((s - 0.3) / 0.7);
    const duck = Math.sin(Math.PI * Math.min(1, Math.max(0, (s - 0.2) / 0.8)));
    const p = lerpPose(sit, stand, k);
    p.spine = [-RECLINE * (1 - k) + 0.45 * duck, 0, 0];
    p.chest = [0.15 * duck, 0, 0];
    p.head = [(RECLINE - 0.06) * (1 - k) + 0.25 * duck, 0, 0];
    // a hand on the door frame to pull himself up, the other off his thigh
    const frame = [0.35, 1.15, 0.25];
    const l = lerp3([0.78, 0.86, 0.42], frame, sm01(s / 0.4));
    const l2 = s < 0.4 ? l : lerp3(frame, [0.25, 0.85, 0.05], sm01((s - 0.6) / 0.4));
    const r = lerp3(thighR, [-0.25, 0.85, 0.1], k);
    return freeHands(p, l2, r, [1, -0.6, -0.3], [-1, -0.6, -0.3]);
  }
  // standing, turned back to the door: his right hand on it and a push
  const s = (u - EXIT_U.out) / (1 - EXIT_U.out);
  const p = pose0();
  const push = Math.sin(Math.PI * Math.min(1, Math.max(0, (s - 0.3) / 0.6)));
  p.spine = [0.1 * push, 0, 0];
  const rest = [-0.25, 0.85, 0.1], door = [-0.15, 1.05, 0.42], shut = [-0.12, 1.05, 0.6];
  const r = s < 0.35 ? lerp3(rest, door, sm01(s / 0.35)) : s < 0.8 ? lerp3(door, shut, sm01((s - 0.35) / 0.45)) : lerp3(shut, rest, sm01((s - 0.8) / 0.2));
  return freeHands(p, [0.25, 0.85, 0.05], r, [1, -0.6, -0.3], [-1, -0.6, -0.3]);
}
/**
 * A tank commander up in his open hatch (ai/tankCrew.js; sim/cars.js placeAboard puts his feet
 * inside the turret, the rim at his waist, turned with it): standing, his hands on the rim, a
 * little forward over it, looking round his sector (u: the clip's clock, 0..1 over 8 s), now and
 * then up and the hands to his eyes (binoculars) for a moment.
 */
export function tankHatchPose(u) {
  const p = pose0();
  const f = TAU * u;
  const look = 0.7 * sin(f) + 0.2 * sin(3 * f + 1);
  // (binoculars: a moment at each end of his look round)
  const bin = Math.max(0, Math.abs(sin(f)) - 0.85) / 0.15;
  p.spine = [0.12, 0.25 * look, 0];
  p.chest = [0.04, 0.15 * look, 0];
  p.head = [-0.05 - 0.1 * bin, 0.45 * look, 0];
  const rimL = [0.32, 0.98, 0.18], rimR = [-0.32, 0.98, 0.18];
  const eyes = [0.05, 1.55, 0.25];
  const lerp3 = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const k = sm01(bin * 1.5);
  return freeHands(p, lerp3(rimL, [eyes[0] + 0.06, eyes[1], eyes[2]], k), lerp3(rimR, [eyes[0] - 0.06, eyes[1], eyes[2]], k), [1, -0.3, -0.6], [-1, -0.3, -0.6]);
}
/**
 * A spell cast (ai/magic.js m.casting, its clock t s): castSpell, the staff hand thrust out and up
 * along the cast, the other hand open towards it, the body leaning in (a bolt, a gust, a ward, a
 * blink); castSky, the weather's and the day's, both arms raised high and wide to the sky, the
 * head back, held while the clouds gather (ai/weatherMagic.js).
 */
export function castPose(kind, t) {
  const p = pose0();
  const lerp3 = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
  if (kind === 'castSky') {
    const k = sm01(t / 0.6), sway = 0.05 * sin(t * 3);
    p.spine = [-0.18 * k, sway, 0];
    p.chest = [-0.08 * k, 0, 0];
    p.head = [-0.45 * k, 0, 0];
    return freeHands(p, lerp3([0.25, 0.85, 0.05], [0.42 + sway, 2.0, 0.12], k), lerp3([-0.25, 0.85, 0.1], [-0.42 + sway, 2.02, 0.12], k), [1, 0.2, -0.6], [-1, 0.2, -0.6]);
  }
  const k = sm01(t / 0.25), back = t > 0.5 ? sm01((t - 0.5) / 0.3) : 0;
  const thrust = k * (1 - back);
  p.spine = [0.15 * thrust, 0.15 * thrust, 0];
  p.head = [-0.05 * thrust, 0, 0];
  return freeHands(p, lerp3([0.25, 0.85, 0.05], [0.18, 1.4, 0.55], thrust), lerp3([-0.25, 0.85, 0.1], [-0.2, 1.5, 0.5], thrust), [1, -0.6, -0.3], [-1, -0.6, -0.3]);
}
/**
 * Getting into or out of a shaped car step by step (FEAT-328, sim/carEntry.js): a plain stance, the hands
 * down, the weapon slung; his hands, feet and hips are put on the car's handles, sill, footwell and seat by
 * the IK over it (render/enemies.js carEntryIK), his back bent by its lean.
 */
export function carStepPose() {
  return freeHands(pose0(), [0.25, 0.85, 0.05], [-0.25, 0.85, 0.1], [1, -0.6, -0.3], [-1, -0.6, -0.3]);
}
/** The car clips (they hold no weapon: slung). */
export const CAR_WORK = { carDrive: 1, carSit: 1, carEnter: 1, carDoorClose: 1, carExit: 1, carStep: 1, tankHatch: 1 };

/* ---------- on a motorcycle or a bicycle (sim/bikeDynamics.js; sim/cars.js placeAboard) ---------- */
/**
 * Astride, in figure space (+z ahead, +x his left; his root RIDER_DROP under the saddle: sim/cars.js
 * SEAT_DROP), from the bike's own geometry (sim/bikeDynamics.js BIKE_GEO, as rig/motorcycleMesh.js
 * draws it): a point of the bike's frame where the rider of a motorcycle or a bicycle sees it.
 */
const bikeSeat = (kind) => ({ at: [BIKES[kind].seatX, BIKES[kind].seatH, 0] });
const onBike = (kind, l) => bikeToFigure(bikeSeat(kind), l);
/** The bars' middle and half their width, straight (a motorcycle's, a bicycle's); a bicycle's crank axle and its arm. */
export const BIKE_BARS = Object.fromEntries(['motorcycle', 'bicycle'].map((k) => {
  const l = onBike(k, gripAt(k, 0, -1, WRIST_BACK)), r = onBike(k, gripAt(k, 0, 1, WRIST_BACK));
  return [k, { c: l.map((v, i) => (v + r[i]) / 2), half: (l[0] - r[0]) / 2 }];
}));
BIKE_BARS.crank = onBike('bicycle', [...BIKE_GEO.bicycle.crank, 0]);
BIKE_BARS.arm = BIKE_GEO.bicycle.arm;
/** His wrists on the grips with the bars turned d (rad, + left: the left grip comes back to him), turned about the steering axis as the bars are: { l, r }. */
export function barGrips(d = 0, kind = 'motorcycle') {
  const k = kind === 'bicycle' ? 'bicycle' : 'motorcycle';
  return { l: onBike(k, gripAt(k, d, -1, WRIST_BACK)), r: onBike(k, gripAt(k, d, 1, WRIST_BACK)) };
}
/** The bars' turn (rad) a ride clip's phase holds (0.5 straight; ends ± this). */
export const BIKE_STEER = 0.6;
/** His ankle with the ball of his foot on a peg or pedal at l (the bike's frame), in figure space. */
const ankleOn = (kind, l) => onBike(kind, [l[0] - ANKLE_ON[0], l[1] + ANKLE_ON[1], l[2]]);
/** The knees' way (figure space): forward, up a little, in to the tank (a motorcycle) or the top tube. */
const KNEE_IN = { motorcycle: 0.22, bicycle: 0.12 };
/**
 * On the saddle: his hip joints HIP_UP over its top, the thighs forward, the knees in against the
 * tank, the balls of his feet on the pegs (the legs solved to them: legIK, so the feet are where
 * the bike's pegs are and the legs are bent to reach them).
 */
function saddleLegs(p, kind = 'motorcycle') {
  const G = BIKE_GEO.motorcycle;
  // (his hips' bone 0.02 over his hip joints: REST)
  const seat = onBike(kind, [BIKES[kind].seatX, BIKE_GEO[kind].seatTop + HIP_UP, 0]);
  p.hipsPos = [0, seat[1] - (REST.thighL.y - REST.hips.y) - REST.hips.y, seat[2]];
  p.thighR = [-1.2, 0, 0.05]; p.thighL = [-1.2, 0, -0.05];
  p.shinR = [1.75, 0, 0]; p.shinL = [1.75, 0, 0];
  p.footR = [-0.35, 0, 0]; p.footL = [-0.35, 0, 0];
  if (kind === 'bicycle') return pedalFeet(p, 0);
  p.lFT = ankleOn('motorcycle', [G.peg[0], G.peg[1], -G.peg[2]]); p.rFT = ankleOn('motorcycle', G.peg);
  p.lFW = p.rFW = 1;
  p.lKnee = [KNEE_IN.motorcycle, 0.35, 1]; p.rKnee = [-KNEE_IN.motorcycle, 0.35, 1];
  return p;
}
/** A bicycle's: the feet on the pedals with the cranks turned a (rad: 0 the right pedal at the top). */
function pedalFeet(p, a) {
  p.lFT = ankleOn('bicycle', pedalAt(a, -1)); p.rFT = ankleOn('bicycle', pedalAt(a, 1));
  p.lFW = p.rFW = 1;
  p.lKnee = [KNEE_IN.bicycle, 0.35, 1]; p.rKnee = [-KNEE_IN.bicycle, 0.35, 1];
  return p;
}
/** Both hands on the grips (the bars turned d), leaning to them. */
function onBars(p, d = 0, kind = 'motorcycle', lean = 0.3) {
  const { l, r } = barGrips(d, kind);
  p.spine = [lean, 0, 0]; p.chest = [0.1, 0, 0]; p.head = [-lean - 0.08, 0.6 * d, 0];
  return freeHands(p, l, r, [1, -0.5, -0.5], [-1, -0.5, -0.5]);
}
/** The left foot down on the ground beside it (stopped: the bike leaning a little onto it), his hips a little over to that side. */
function footDown(p) {
  p.hipsPos = [p.hipsPos[0] + 0.04, p.hipsPos[1], p.hipsPos[2]];
  // (the ground RIDER_DROP and the saddle's height under his root, a third of a metre out: sim/bikeDynamics.js groundFoot)
  p.lFT = [0.32, -(BIKES.motorcycle.seatH - 0.45) + 0.12, 0.2]; p.lFW = 1; p.lKnee = [0.5, 0.2, 1];
  return p;
}
/**
 * A bike clip's pose at u (0..1; OperatorFigure.setPhase holds it where the sim says).
 *   bikeRide       u the bars' turn (0.5 straight, ± BIKE_STEER): hands on the grips, knees in,
 *                  head into the turn (the lean is the bike's: the figure is tilted with it)
 *   bikeFootDown   stopped: upright, the left foot down
 *   bikePedal      u the crank's turn: the legs round with the pedals (a bicycle)
 *   bikeWheelie    the front up: he leans forward over the bars (the bike is back under him)
 *   bikeStand      standing on the pegs over rough ground and in the air (u: the bars' turn)
 *   bikeMount      u through getting on: beside it on its left, a hand on the grip, the right leg
 *                  swung up and over the back, down into the saddle
 *   bikeVault      u through the vault onto a moving bike: running, both hands on the bars, the
 *                  legs tucked over, into the saddle
 *   bikeFall       thrown off: out of the saddle, arms out (a ragdoll takes him in the world)
 *   bikeAim, bikeShoot   one-handed: the left hand on its grip, the weapon up in the right
 */
export function bikeClipPose(name, u = 0.5, t = 0, kind = 'motorcycle') {
  const p = saddleLegs(pose0(), name === 'bikePedal' ? 'bicycle' : kind);
  const d = (u - 0.5) * 2 * BIKE_STEER;
  if (name === 'bikeRide') return onBars(p, d, kind);
  if (name === 'bikeFootDown') return footDown(onBars(p, 0, kind, 0.15));
  if (name === 'bikePedal') {
    // (the feet on the pedals round the crank: u its turn)
    pedalFeet(p, TAU * u);
    p.hipsPos = [0.012 * sin(TAU * u), p.hipsPos[1], p.hipsPos[2]];
    onBars(p, 0, 'bicycle', 0.45);
    p.hips = [0, 0, 0.04 * sin(TAU * u)];
    return p;
  }
  if (name === 'bikeWheelie') {
    onBars(p, 0, kind, 0.55);
    p.head = [-0.75, 0, 0];
    return p;
  }
  if (name === 'bikeStand') {
    // (up off the saddle, his weight on the pegs: the knees bent, his hips back over them)
    p.hipsPos = [0, -0.25, -0.14];
    p.thighR = [-0.6, 0, 0.05]; p.thighL = [-0.6, 0, -0.05];
    p.shinR = [1.0, 0, 0]; p.shinL = [1.0, 0, 0];
    p.footR = [-0.4, 0, 0]; p.footL = [-0.4, 0, 0];
    onBars(p, d, kind, 0.55);
    p.head = [-0.6, 0.6 * d, 0];
    return p;
  }
  if (name === 'bikeMount' || name === 'bikeVault') {
    const vault = name === 'bikeVault';
    const ride = onBars(saddleLegs(pose0()), 0, kind);
    // beside it on its left (his root is the saddle's: down to the ground, out to the side), or running at it
    const side = onBars(pose0(), 0, kind, 0.3);
    side.hipsPos = vault ? [0.25, -0.2, -0.3] : [0.45, -0.41, 0.02];
    if (vault) {
      side.thighR = [0.5, 0, 0]; side.thighL = [-0.8, 0, 0]; side.shinR = [0.9, 0, 0]; side.shinL = [0.4, 0, 0];
    }
    // the right leg up behind and over the back of the saddle (a vault: both legs tucked under him)
    const over = onBars(pose0(), 0, kind, 0.55);
    over.hipsPos = vault ? [0.1, -0.05, -0.1] : [0.28, -0.3, -0.05];
    if (vault) {
      over.thighR = [-1.5, 0, 0.1]; over.thighL = [-1.5, 0, -0.1]; over.shinR = [2.0, 0, 0]; over.shinL = [2.0, 0, 0];
    } else {
      over.thighR = [0.6, 0, -1.0]; over.shinR = [1.2, 0, 0]; over.footR = [0.3, 0, 0];
    }
    // (the feet free of the pegs until he is over the saddle: the same targets, weighed in as he comes down)
    for (const q of [side, over]) Object.assign(q, { lFT: ride.lFT, rFT: ride.rFT, lKnee: ride.lKnee, rKnee: ride.rKnee });
    const K = vault ? [[0, side], [0.45, over], [1, ride]] : [[0, side], [0.4, over], [0.7, ride], [1, ride]];
    return keyed(K, u);
  }
  if (name === 'bikeFall') {
    const ride = onBars(saddleLegs(pose0()), 0, kind);
    const off = freeHands(pose0(), [0.7, 1.4, 0.3], [-0.7, 1.4, 0.3], [1, 0.3, 0], [-1, 0.3, 0]);
    off.hips = [0.4, 0, 1.0]; off.hipsPos = [0.4, -0.2, 0.3]; off.spine = [-0.3, 0, 0.3]; off.head = [0.3, 0, 0];
    off.thighR = [-0.7, 0, 0.4]; off.thighL = [-0.2, 0, -0.5]; off.shinR = [0.9, 0, 0]; off.shinL = [0.5, 0, 0];
    Object.assign(off, { lFT: ride.lFT, rFT: ride.rFT, lKnee: ride.lKnee, rKnee: ride.rKnee });
    return lerpPose(ride, off, sm01(Math.min(1, u * 1.6)));
  }
  // bikeAim, bikeShoot: the left hand on its grip, up with the weapon in the right
  p.spine = [0.15, 0, 0];
  aimUpper(p, 1);
  const { l } = barGrips(0, kind);
  p.lG = 0; p.lH = 0; p.lW = 1; p.lTW = l; p.lPole = [1, -0.5, -0.5];
  if (name === 'bikeShoot') {
    const r = burst(t);
    p.recoil = r; p.chest[0] -= 0.03 * r; p.head[0] -= 0.02 * r;
  }
  return p;
}
/* ---------- on a horse (sim/mounts.js; his root 0.45 m under the saddle, as on a bike's pegs) ---------- */
/** Astride a horse: the thighs round its barrel, forward and apart; the lower legs down its sides, heels down in the stirrups. */
function horseLegs(p) {
  p.hipsPos = [0, -0.5, -0.04];
  p.thighR = [-0.75, 0, -0.6]; p.thighL = [-0.75, 0, 0.6];
  p.shinR = [0.95, 0, 0]; p.shinL = [0.95, 0, 0];
  p.footR = [-0.15, 0, 0]; p.footL = [-0.15, 0, 0];
  return p;
}
/**
 * A horse clip's pose at u (0..1, its loop):
 *   horseRide    upright in the saddle, the reins in both hands low over the withers, moving with the horse
 *   horseLance   the charge: leaning forward, the lance couched under his right arm (his hand at his hip,
 *                the lance itself his horse's: render/beasts.js), the reins in his left
 *   horseSword   a cut from the saddle: the sword up and back over his right shoulder, down past the horse's neck
 */
export function horseClipPose(name, u = 0, t = 0) {
  const p = horseLegs(pose0());
  const f = TAU * u;
  p.hipsPos[1] += 0.012 * Math.sin(2 * f);
  if (name === 'horseRide') {
    p.spine = [0.08, 0, 0]; p.chest = [0.04, 0, 0]; p.head = [-0.1, 0.12 * Math.sin(f * 0.5), 0];
    return freeHands(p, [0.1, 0.56, 0.36], [-0.1, 0.56, 0.36], [1, -0.5, -0.5], [-1, -0.5, -0.5]);
  }
  if (name === 'horseBow' || name === 'horseBowBack') {
    // the composite bow drawn from the saddle: to his left as he passes (the target on his left), or
    // turned back over the horse's rump (the Parthian shot); drawn to the cheek, loosed, drawn again
    const back = name === 'horseBowBack';
    const d = Math.min(1, u * 1.6), loose = u > 0.75 ? (u - 0.75) / 0.25 : 0;
    p.spine = [0.04, back ? 0.55 : 0.35, 0]; p.chest = [0, back ? 0.75 : 0.45, 0]; p.head = [0, back ? 0.5 : 0.4, 0];
    const l = back ? [0.42, 1.02, -0.52] : [0.62, 1.02, 0.18];
    const r = back ? [0.08 - 0.12 * d + 0.1 * loose, 1.04, -0.04 + 0.25 * d] : [0.2 - 0.3 * d + 0.12 * loose, 1.06, 0.1];
    return freeHands(p, l, r, [1, -0.3, -0.6], [-1, -0.3, -0.6]);
  }
  if (name === 'horseLance') {
    p.spine = [0.28, 0, 0]; p.chest = [0.06, -0.15, 0]; p.head = [-0.32, 0, 0];
    return freeHands(p, [0.08, 0.62, 0.42], [-0.2, 0.6, 0.12], [1, -0.5, -0.5], [-1, -0.8, 0.2]);
  }
  // horseSword: the right hand from up behind his shoulder, forward and down to the left of the neck
  const k = 0.5 - 0.5 * Math.cos(f);
  p.spine = [0.12 + 0.2 * k, 0, 0]; p.chest = [0.05, -0.35 + 0.6 * k, 0]; p.head = [-0.15, -0.2 + 0.3 * k, 0];
  const r = [-0.32 + 0.1 * k, 1.25 - 0.65 * k, -0.08 + 0.6 * k];
  return freeHands(p, [0.1, 0.56, 0.36], r, [1, -0.5, -0.5], [-1, 0.2, -0.6]);
}

/** The bike clips that hold no weapon (it is slung: both hands on the bars). */
export const BIKE_WORK = { bikeRide: 1, bikeFootDown: 1, bikePedal: 1, bikeWheelie: 1, bikeStand: 1, bikeMount: 1, bikeVault: 1, bikeFall: 1 };
/**
 * The firing clips for a weapon's recoil R (ai/recoil.js recoilSpec: its kick, its muzzle rise,
 * its recovery, the fire mode's rounds) and the shooter's control (1 a regular; less, a better
 * shot): one trigger pull, the kick back into the shoulder each round, the climb piling up over a
 * burst and pulled down again. [duration, pose(t)] for shoot, crouchShoot, proneShoot.
 */
/* ---------- casualties: down wounded, dragged out, first aid (ai/casualty.js) ---------- */
/**
 * Where the dragged man's root goes, from the rescuer's (both facing the same way: the rescuer
 * looks at him, walking backwards; the casualty lies on his back, his head towards the rescuer,
 * his shoulders in the rescuer's hands): DRAG_OFF m ahead of the rescuer's root.
 */
export const DRAG_OFF = 1.05;
/** The rescuer's hands (figure space) on the casualty's vest collar while dragging. */
const DRAG_HANDS = [[0.13, 0.5, 0.52], [-0.13, 0.5, 0.52]];
/** Lying on his back, hurt: one hand pressed on the wound (the right thigh), a knee up, writhing a little. */
function downPose(p, f, lift = 0) {
  p.hips = [-1.5 + lift, 0.04 * sin(f), 0.05 * sin(f * 0.5)];
  p.hipsPos = [0, -0.8, 0];
  p.spine = [-0.1 - 0.04 * sin(f), 0, 0];
  p.neck = [0.2, 0, 0];
  p.head = [0.35 + 0.06 * sin(f), 0.2 * sin(f * 0.5), 0];
  p.thighR = [-0.55, 0, -0.12]; p.shinR = [1.05, 0, 0]; p.footR = [-0.3, 0, 0];
  p.thighL = [0.05, 0, 0.12]; p.shinL = [0.12, 0, 0]; p.footL = [0.6, 0, 0];
  p.sling = 1; p.lG = 0; p.lH = 0; p.rG = 0; p.rH = 0;
  // the left hand pressing the wound high on the right thigh; the right arm out on the ground
  p.lTW = [-0.1, 0.28 + 0.02 * sin(f), 0.28]; p.lW = 1; p.lPole = [1, 0.3, 0.6];
  p.rTW = [-0.42, 0.1, -0.35]; p.rW = 1;
  return p;
}
const CAS_CLIPS = {
  woundedDown: [2.6, (t, u) => downPose(pose0(), TAU * u)],
  // dragged by the collar: the shoulders lifted off the ground by the pull, the legs trailing, the
  // right arm limp at his side, a hand still on the wound
  dragged: [1.2, (t, u) => {
    const p = downPose(pose0(), TAU * u, 0.32);
    p.hipsPos = [0, -0.84, 0];
    p.thighR = [-0.15, 0, -0.08]; p.shinR = [0.25, 0, 0]; p.thighL = [0.05, 0, 0.08]; p.shinL = [0.1, 0, 0];
    p.footR = [0.5, 0, 0]; p.footL = [0.55, 0, 0];
    p.head = [0.1, 0.12 * sin(TAU * u), 0];
    p.rTW = [-0.3, 0.12, 0.15];
    return p;
  }],
  // the rescuer: bent low, walking backwards, both hands on the casualty's collar, the rifle on his back
  dragCasualty: [1.2, (t, u) => {
    const p = walkLegs(pose0(), -TAU * u, 0.3);
    p.hipsPos[1] -= 0.28; p.hipsPos[2] = 0.05;
    p.thighR[0] -= 0.45; p.thighL[0] -= 0.45; p.shinR[0] += 0.55; p.shinL[0] += 0.55;
    p.footR[0] -= 0.1; p.footL[0] -= 0.1;
    p.spine = [0.65, 0, 0]; p.chest = [0.2, 0, 0]; p.head = [-0.55, 0, 0];
    p.sling = 1; p.lG = 0; p.lH = 0; p.rG = 0; p.rH = 0;
    p.lTW = DRAG_HANDS[0].slice(); p.rTW = DRAG_HANDS[1].slice(); p.lW = 1; p.rW = 1;
    p.lPole = [1, -0.4, -0.3]; p.rPole = [-1, -0.4, -0.3];
    return p;
  }],
  // first aid: kneeling by him, a tourniquet on the leg: both hands working low ahead
  firstAid: [2.0, (t, u) => {
    const p = droneKneel(pose0(), 1);
    const f = TAU * u;
    p.spine = [0.55, 0, 0]; p.head = [-0.35, 0, 0]; p.sling = 1;
    p.lTW = [0.12 + 0.05 * sin(f), 0.3 + 0.04 * sin(2 * f), 0.5]; p.rTW = [-0.06 - 0.05 * sin(f), 0.3 - 0.04 * sin(2 * f), 0.52]; p.lW = 1; p.rW = 1;
    return p;
  }],
};
export const CASUALTY = { woundedDown: 1, dragged: 1, dragCasualty: 1, firstAid: 1, coverFire: 1 };

/* ---------- the retreat (ai/retreat.js): backing off aiming, the fireman's carry, the tripwire ---------- */
/**
 * The fireman's carry. The carried man's root rides on the carrier's, turned a quarter to his left
 * (ai/retreat.js: yaw + PI/2): in his own frame he lies face down across the carrier's shoulders,
 * his belly over the carrier's neck (his hips a hand behind it, towards his legs), his upper body
 * hanging down the carrier's left side, his legs down the right in front, his arms dangling. The
 * carrier: his weapon slung (sling2), a little bent under the load, the right arm round the man's
 * legs holding his wrist at the front, the left hand steadying him on the left shoulder.
 */
function carriedPose(p, f) {
  p.hips = [1.5, 0.03 * sin(f), 0.04 * sin(f)];
  p.hipsPos = [0.04, 0.62 + 0.012 * sin(2 * f), -0.2];
  p.spine = [0.55, 0, 0]; p.chest = [0.45, 0, 0]; p.neck = [0.25, 0, 0]; p.head = [0.25 + 0.06 * sin(f), 0.05 * sin(f), 0];
  p.thighR = [-1.0, 0, -0.06]; p.thighL = [-0.9, 0, 0.06]; p.shinR = [0.55 + 0.08 * sin(f), 0, 0]; p.shinL = [0.62 - 0.08 * sin(f), 0, 0];
  p.footR = [0.45, 0, 0]; p.footL = [0.45, 0, 0];
  p.sling = 1; p.lG = 0; p.lH = 0; p.rG = 0; p.rH = 0;
  p.lTW = [0.14, 0.86 + 0.04 * sin(f), 0.42 + 0.03 * cos(f)]; p.rTW = [-0.1, 0.84 - 0.04 * sin(f), 0.46]; p.lW = 1; p.rW = 1;
  p.lPole = [1, 0, -0.4]; p.rPole = [-1, 0, -0.4];
  return p;
}
function carrierPose(p, f, amp = 0.26) {
  walkLegs(p, f, amp);
  p.hipsPos[1] -= 0.07; p.thighR[0] -= 0.12; p.thighL[0] -= 0.12; p.shinR[0] += 0.22; p.shinL[0] += 0.22;
  p.spine = [0.22, 0.04 * sin(f), 0]; p.chest = [0.05, 0, 0]; p.head = [-0.25, 0, 0];
  handsFree(p);
  p.sling2 = 1;
  p.rTW = [-0.2, 1.32, 0.24]; p.lTW = [0.27, 1.5, -0.04]; p.rW = 1; p.lW = 1;
  p.rPole = [-1, -0.3, -0.5]; p.lPole = [1, 0.4, -0.6];
  return p;
}
/**
 * Up into the carry (the carrier, RT_T.lift s): down into a squat by him, hands under his arms,
 * pulls him up against his chest, dips a shoulder under his middle and stands with him. Played
 * backwards it puts him down again. The casualty's half ('lifted'): from lying, pulled up slumped
 * against the carrier, then over onto the shoulders.
 */
// (built on first use: handsFree needs FREE_R, defined further down)
let LIFT_K0 = null, LIFTED_K0 = null;
const LIFT_K = () => (LIFT_K0 ??= (() => {
  const squat = (e, o) => {
    const p = pose0();
    const c = crouchLegs(pose0());
    for (const k of ['hipsPos', 'thighR', 'thighL', 'shinR', 'shinL', 'footR', 'footL']) p[k] = c[k].map((v) => v * e);
    handsFree(p);
    p.sling2 = 1;
    p.lW = p.rW = 1;
    return Object.assign(p, o);
  };
  return [
    [0, squat(0, { lW: 0, rW: 0, lTW: [0.25, 0.97, 0.07], rTW: [-0.25, 0.97, 0.07] })],
    [0.7, squat(1, { spine: [0.6, 0, 0], head: [-0.2, 0, 0], lTW: [0.2, 0.35, 0.35], rTW: [-0.2, 0.35, 0.35] })],
    [1.5, squat(0.75, { spine: [0.35, 0, 0], head: [-0.1, 0, 0], lTW: [0.25, 1.0, 0.25], rTW: [-0.2, 0.9, 0.3] })],
    [2.0, squat(0.45, { spine: [0.45, 0, 0.1], head: [-0.2, 0, 0], lTW: [0.27, 1.25, 0.05], rTW: [-0.2, 1.1, 0.28] })],
    [RT_T.lift, carrierPose(pose0(), 0, 0)],
  ];
})());
const LIFTED_K = () => (LIFTED_K0 ??= [
  [0, downPose(pose0(), 0)],
  [0.7, downPose(pose0(), 0)],
  [1.5, Object.assign(downPose(pose0(), 0), { hips: [0.3, 0, 0], hipsPos: [0, -0.3, 0.05], spine: [0.5, 0, 0], neck: [0.3, 0, 0], head: [0.5, 0, 0], thighR: [-0.3, 0, -0.06], thighL: [-0.3, 0, 0.06], shinR: [0.7, 0, 0], shinL: [0.7, 0, 0], footR: [0.2, 0, 0], footL: [0.2, 0, 0], lTW: [0.18, 0.65, 0.3], rTW: [-0.18, 0.65, 0.3], lW: 1, rW: 1 })],
  [2.0, Object.assign(carriedPose(pose0(), 0), { hips: [1.0, 0, 0], hipsPos: [0.04, 0.3, -0.1] })],
  [RT_T.lift, carriedPose(pose0(), 0)],
]);
/**
 * The tripwire (RT_T.wire s): kneeling just past the doorway, facing back through it, his weapon
 * slung: the charge out of the pouch on his right hip, onto the right-hand jamb low down and
 * pressed home; the wire's end from the charge, run across to the left-hand jamb low, pulled taut
 * and tied off; up off the ground with his hands.
 */
const WIRE_HANDS = [
  // t, right hand, left hand, lean (to the side the work is on: + left)
  [0, [-0.25, 0.97, 0.07], [0.25, 0.97, 0.07], 0],
  [0.6, [-0.22, 0.95, -0.05], [0.2, 0.9, 0.2], 0],
  [1.2, [-0.38, 0.26, 0.55], [-0.22, 0.3, 0.55], -0.12],
  [1.8, [-0.4, 0.24, 0.56], [-0.26, 0.27, 0.56], -0.14],
  [2.4, [-0.38, 0.25, 0.55], [-0.3, 0.22, 0.55], -0.14],
  [2.8, [-0.38, 0.24, 0.55], [-0.36, 0.2, 0.56], -0.12],
  [4.0, [-0.3, 0.25, 0.5], [0.48, 0.18, 0.5], 0.14],
  [4.6, [0.36, 0.2, 0.52], [0.5, 0.18, 0.5], 0.16],
  [4.9, [0.4, 0.22, 0.5], [0.46, 0.2, 0.52], 0.15],
  [RT_T.wire, [-0.2, 0.6, 0.35], [0.2, 0.6, 0.35], 0],
];
function wirePose(t) {
  const p = droneKneel(pose0(), sm01(t / 0.5));
  handsFree(p);
  p.sling2 = 1;
  const K = (j) => WIRE_HANDS.map((k) => [k[0], Array.isArray(k[j]) ? k[j] : [k[j]]]);
  p.rTW = pathK(K(1), t); p.lTW = pathK(K(2), t);
  const lean = pathK(K(3), t)[0];
  // the fingers at work: a little to and fro while fixing and tying
  const work = env(t, 1.2, 1.4, 2.4, 2.7) + env(t, 4.5, 4.6, 4.9, 5.0);
  p.rTW[0] += 0.015 * work * sin(t * 22); p.lTW[2] += 0.012 * work * sin(t * 19);
  p.rW = p.lW = env(t, 0, 0.3, RT_T.wire - 0.2, RT_T.wire + 1);
  p.spine = [0.45 * env(t, 0.6, 1.2, RT_T.wire - 0.4, RT_T.wire), 0, -lean * 0.8];
  p.chest = [0.15, 0, -lean * 0.6];
  p.head = [0.2, lean * 1.6, 0];
  p.rPole = [-1, -0.6, -0.4]; p.lPole = [1, -0.6, -0.4];
  return p;
}
const RETREAT_CLIPS = {
  // backing away from the threat, crouched a little, the weapon up at it (the upper body turned to
  // the aim like aimWalk): the walk cycle run backwards
  aimWalkBack: [1.3, (t, u) => {
    const p = walkLegs(pose0(), -TAU * u, 0.26), f = TAU * u;
    p.hipsPos[1] -= 0.1; p.thighR[0] -= 0.2; p.thighL[0] -= 0.2; p.shinR[0] += 0.32; p.shinL[0] += 0.32;
    p.spine[0] = 0.12;
    aimUpper(p, 1); p.wOff = [0, 0.005 * sin(2 * f), 0];
    return p;
  }],
  fireCarry: [1.5, (t, u) => carrierPose(pose0(), TAU * u)],
  carried: [1.5, (t, u) => carriedPose(pose0(), TAU * u)],
  liftCasualty: [RT_T.lift, (t) => keyed(LIFT_K(), t)],
  lifted: [RT_T.lift, (t) => keyed(LIFTED_K(), t)],
  putDownCasualty: [RT_T.putDown, (t) => keyed(LIFT_K(), RT_T.lift * (1 - t / RT_T.putDown))],
  setDown: [RT_T.putDown, (t) => keyed(LIFTED_K(), RT_T.lift * (1 - t / RT_T.putDown))],
  setTripwire: [RT_T.wire, (t) => wirePose(t)],
  // the hand signal to fall back (ai/retreatRadio.js): the left arm straight up, the hand circling
  // over the helmet (rally), then swept back over the shoulder to the rear, the weapon in the right
  signalFallBack: [RT_T.signal, (t) => {
    const p = stance(pose0());
    const g = env(t, 0.05, 0.3, RT_T.signal - 0.3, RT_T.signal - 0.02);
    const a = TAU * 2 * Math.min(1, Math.max(0, (t - 0.3) / 1.0)); // two circles
    const back = env(t, 1.25, 1.5, RT_T.signal - 0.3, RT_T.signal + 1);
    p.lG = 1 - g; p.lH = 0; p.lPole = [1, 0.2, -0.2];
    const up = [0.12 + 0.1 * cos(a), 2.02, 0.04 + 0.1 * sin(a)], rear = [0.36, 1.55, -0.32];
    p.lT = up.map((v, i) => v + (rear[i] - v) * back);
    p.head = [0, 0.4 * g, 0]; p.chest = [0, 0.12 * g, 0]; p.wOff = [0, -0.04 * g, 0];
    return p;
  }],
};
/** The retreat's clips that place the weapons themselves (slung) or hold none. */
/** The rope drill's clips that place the weapons themselves (slung on the back): ai/ropeTeam.js. */
export const ROPE_DRILL = { rappelQuick: 1, anchorRope: 1, throwRope: 1 };
export const RETREAT = { fireCarry: 1, carried: 1, liftCasualty: 1, lifted: 1, putDownCasualty: 1, setDown: 1, setTripwire: 1 };
const RETREAT_ONCE = { signalFallBack: 1, liftCasualty: 1, lifted: 1, putDownCasualty: 1, setDown: 1, setTripwire: 1 };
const RETREAT_LABELS = { signalFallBack: 'Sig: fall back (rally, to the rear)', aimWalkBack: 'Aim-walk backwards', fireCarry: "Fireman's carry (carrier + casualty)", carried: 'Carried (casualty)', liftCasualty: 'Lift casualty (into the carry)', lifted: 'Lifted (casualty)', putDownCasualty: 'Put casualty down', setDown: 'Set down (casualty)', setTripwire: 'Set a tripwire (kneel, fix, string)' };

const SHOOT_CACHE = new Map();
export function shootClips(R = recoilSpec('rifle'), control = 1) {
  const dur = pullTime(R);
  // a pump action: after the round the support hand runs the pump back and forward along the barrel
  const pt = pumpTimes(R);
  const pump = (p, t) => {
    if (pt) p.lGo[0] -= PUMP_STROKE * env(t, pt[0], pt[0] + 0.42 * R.pump, pt[0] + 0.55 * R.pump, pt[1]);
    return p;
  };
  return {
    shoot: [dur, (t) => {
      const p = stance(pose0());
      aimUpper(p, 1);
      const { kick: r, climb } = recoilAt(R, t, control);
      p.recoil = r; p.climb = climb; p.chest[0] -= 0.03 * r + 0.3 * climb; p.head[0] -= 0.02 * r;
      return pump(p, t);
    }],
    crouchShoot: [dur, (t) => {
      const p = crouchLegs(pose0());
      p.spine[0] = 0.12; p.head[0] = -0.1; aimUpper(p, 1);
      const { kick: r, climb } = recoilAt(R, t, control);
      p.recoil = r; p.climb = climb; p.chest[0] -= 0.03 * r + 0.3 * climb;
      return pump(p, t);
    }],
    // on one knee (the overwatch at a rope's foot: ai/ropeTeam.js), the knee taking the kick
    kneelShoot: [dur, (t) => {
      const p = kneelLegs(pose0());
      aimUpper(p, 1);
      const { kick: r, climb } = recoilAt(R, t, control);
      p.recoil = r; p.climb = climb; p.chest[0] -= 0.03 * r + 0.3 * climb;
      return pump(p, t);
    }],
    proneShoot: [dur, (t) => {
      const p = prone(pose0());
      const { kick: r, climb } = recoilAt(R, t, control);
      // (lying on it: the muzzle climbs off the ground ahead, the shoulder takes the kick)
      p.wOff = [0, -0.03 * r, -0.012 * r - 0.4 * climb]; p.head[0] -= 0.03 * r;
      return pump(p, t);
    }],
  };
}
/** How far the pump runs back along the barrel (m). */
export const PUMP_STROKE = 0.095;
const J = (o) => Object.assign(pose0(), o);
/** Kneeling on the right knee (e: 0 standing .. 1 down), the rifle hanging at the front, hands free. */
function droneKneel(p, e) {
  const K = { hipsPos: [0, -0.45, 0], thighR: [0.05, 0, -0.05], shinR: [1.5, 0, 0], footR: [-0.1, 0, 0], thighL: [-1.45, 0, 0.08], shinL: [1.45, 0, 0], footL: [0, 0, 0], spine: [0.22, 0, 0], head: [-0.12, 0, 0] };
  for (const k in K) p[k] = K[k].map((v) => v * e);
  p.wRot = [0.9, 0.2, 0.3]; p.wOff = [0.05, -0.15, 0.12];
  p.lG = 0; p.rG = 0; p.lH = 0; p.rH = 0; p.lPole = [1, -0.6, -0.4]; p.rPole = [-1, -0.6, -0.4];
  p.lT = [0.25, 0.97, 0.07]; p.rT = [-0.25, 0.97, 0.07];
  return p;
}
/** Slip the pack off, kneel, open it, take the drone out, put it down, goggles, controller, launch. */
const DRONE_K = [
  // t, kneel, lT, rT, lTW, rTW, lW, bagP, bagR, droneP, spine lean
  [0.0, 0, [0.25, 0.97, 0.07], [-0.25, 0.97, 0.07], null, null, 0, PACK_C, [0, 0, 0], [0, 1.25, -0.25], 0],
  [0.5, 0, [0.13, 1.42, 0.15], [-0.13, 1.42, 0.15], null, null, 0, PACK_C, [0, 0, 0], [0, 1.25, -0.25], 0],
  [1.0, 0, [0.22, 1.42, -0.18], [-0.13, 1.42, 0.15], null, null, 0, [0.1, 1.15, -0.28], [0, 0, -0.3], [0, 1.25, -0.25], 0],
  [1.6, 0.2, null, null, [0.44, 1.02, 0.25], [0.17, 1.02, 0.3], 1, [0.3, 1.0, 0.25], [0, 1.6, 0], [0, 1.25, -0.25], 0.1],
  [2.3, 1, null, null, [0.19, 0.3, 0.62], [-0.09, 0.3, 0.62], 1, [0.05, 0.16, 0.62], [-1.5, 3.14, 0], [0.05, 0.2, 0.62], 0.35],
  [3.0, 1, null, null, [0.27, 0.33, 0.5], [-0.17, 0.33, 0.5], 1, [0.05, 0.16, 0.62], [-1.5, 3.14, 0], [0.05, 0.2, 0.62], 0.35],
  [3.6, 1, null, null, [0.2, 0.74, 0.5], [-0.1, 0.74, 0.5], 1, [0.05, 0.16, 0.62], [-1.5, 3.14, 0], [0.05, 0.74, 0.5], 0.15],
  [4.4, 1, null, null, [0.2, 0.13, 1.08], [-0.1, 0.13, 1.08], 1, [0.05, 0.16, 0.62], [-1.5, 3.14, 0], [0.05, 0.05, 1.15], 0.6],
  [5.0, 1, [0.08, 1.62, 0.12], [-0.08, 1.62, 0.12], null, null, 0, [0.05, 0.16, 0.62], [-1.5, 3.14, 0], [0.05, 0.05, 1.15], 0.2],
  [5.6, 1, [0.075, 1.12, 0.28], [-0.075, 1.12, 0.28], null, null, 0, [0.05, 0.16, 0.62], [-1.5, 3.14, 0], [0.05, 0.05, 1.15], 0.22],
  [7.0, 1, [0.075, 1.12, 0.28], [-0.075, 1.12, 0.28], null, null, 0, [0.05, 0.16, 0.62], [-1.5, 3.14, 0], [0.05, 0.05, 1.15], 0.22],
];
/** When the drone shows (taken out), lifts off; the goggles and the controller (s into deployDrone). */
export const DRONE_T = { show: 2.9, goggles: 5.2, controller: 5.5, launch: 6.0, packDown: 2.3 };
function droneDeploy(t) {
  let i = 0;
  while (i < DRONE_K.length - 2 && t > DRONE_K[i + 1][0]) i++;
  const a = DRONE_K[i], b = DRONE_K[i + 1], f = sm01((t - a[0]) / (b[0] - a[0]));
  const L = (x, y) => lerpA(x, y, f);
  const p = droneKneel(pose0(), a[1] + (b[1] - a[1]) * f);
  const cs = (k, d) => a[k] ?? b[k] ?? d;
  const cs2 = (k, d) => b[k] ?? a[k] ?? d;
  p.lT = L(cs(2, p.lT), cs2(2, p.lT)); p.rT = L(cs(3, p.rT), cs2(3, p.rT));
  p.lTW = L(cs(4) ?? [0, 0, 0], cs2(4) ?? [0, 0, 0]); p.rTW = L(cs(5) ?? [0, 0, 0], cs2(5) ?? [0, 0, 0]);
  p.lW = p.rW = a[6] + (b[6] - a[6]) * f;
  p.bagP = L(a[7], b[7]); p.bagR = L(a[8], b[8]); p.droneP = L(a[9], b[9]);
  p.spine[0] += a[10] + (b[10] - a[10]) * f;
  p.head[0] += 0.25 * env(t, 1.4, 1.8, 4.6, 5.0) - 0.15 * env(t, 4.8, 5.0, 5.3, 5.5);
  return p;
}
const DIE_KEYS = (() => {
  const k3 = J({ hips: [-1.45, 0.15, 0.05], hipsPos: [0, -0.71, -0.78], thighR: [0.32, 0, -0.1], shinR: [0.22, 0, 0], thighL: [0.2, 0, 0.15], shinL: [0.5, 0, 0], chest: [-0.08, 0, 0], head: [-0.25, 0.5, 0], wOff: [0, -0.06, 0.12], wRot: [0.3, 0.3, -0.8] });
  return [[0, J({})],
    [0.3, J({ hipsPos: [0, -0.12, -0.05], thighR: [-0.25, 0, 0], shinR: [0.6, 0, 0], thighL: [-0.1, 0, 0], shinL: [0.4, 0, 0], footR: [-0.3, 0, 0], chest: [-0.28, 0.1, 0], head: [0.25, 0, 0], wOff: [0, -0.05, 0.05], wRot: [0, 0, -0.3] })],
    [0.72, J({ hips: [-0.75, 0.1, 0], hipsPos: [0, -0.48, -0.38], thighR: [-0.5, 0, 0], shinR: [0.9, 0, 0], thighL: [-0.35, 0, 0], shinL: [0.7, 0, 0], chest: [-0.2, 0, 0], head: [-0.2, 0, 0], wOff: [0, -0.08, 0.1], wRot: [0, 0.2, -0.6] })],
    [1.08, k3], [1.2, Object.assign(J({}), k3, { hipsPos: [0, -0.67, -0.78], chest: [-0.16, 0, 0] })], [1.45, k3]];
})();
const JUMP_KEYS = [
  [0, J({})],
  [0.22, J({ hipsPos: [0, -0.2, 0], thighR: [-0.65, 0, 0], thighL: [-0.65, 0, 0], shinR: [1.2, 0, 0], shinL: [1.2, 0, 0], footR: [-0.55, 0, 0], footL: [-0.55, 0, 0], spine: [0.3, 0, 0], head: [-0.2, 0, 0], wOff: [0, -0.03, 0] })],
  [0.36, J({ hipsPos: [0, 0.12, 0], thighR: [0.15, 0, 0], thighL: [0.1, 0, 0], shinR: [0.1, 0, 0], shinL: [0.1, 0, 0], footR: [0.35, 0, 0], footL: [0.35, 0, 0], spine: [-0.05, 0, 0], wOff: [0, 0.04, 0] })],
  [0.57, J({ hipsPos: [0, 0.48, 0], thighR: [-0.85, 0, 0], thighL: [-0.7, 0, 0], shinR: [1.4, 0, 0], shinL: [1.2, 0, 0], footR: [-0.3, 0, 0], footL: [-0.3, 0, 0], spine: [0.15, 0, 0], wOff: [0, 0.05, 0] })],
  [0.76, J({ hipsPos: [0, 0.08, 0], thighR: [-0.25, 0, 0], thighL: [-0.25, 0, 0], shinR: [0.4, 0, 0], shinL: [0.4, 0, 0], footR: [0.2, 0, 0], footL: [0.2, 0, 0] })],
  [0.86, J({ hipsPos: [0, -0.24, 0], thighR: [-0.75, 0, 0], thighL: [-0.75, 0, 0], shinR: [1.35, 0, 0], shinL: [1.35, 0, 0], footR: [-0.6, 0, 0], footL: [-0.6, 0, 0], spine: [0.35, 0, 0], head: [-0.2, 0, 0], wOff: [0, -0.04, 0] })],
  [1.1, J({})],
];
const RELOAD_KEYS = [ // [t, lMag, lMagOff, lT, lPole]
  [0, 1, [0, 0, 0], [0, 0, 0], [0, 0, 0]], [0.35, 1, [0, 0, 0], [0, 0, 0], [0.5, -1, 0.2]], [0.45, 1, [0, 0, 0], [0, 0, 0], [0.5, -1, 0.2]], [0.75, 1, REL, [0, 0, 0], [0.5, -1, 0.2]], [0.85, 1, REL, [0, 0, 0], [0.5, -1, 0.2]],
  [1.25, 0, [0, 0, 0], [0.21, 1.0, -0.17], [1, -0.3, -1]], [1.36, 0, [0, 0, 0], [0.21, 1.0, -0.17], [1, -0.3, -1]], [1.85, 1, [0, -0.13, 0.05], [0.21, 1.0, -0.17], [0.5, -1, 0.2]],
  [2.1, 1, [0, 0, 0], [0, 0, 0], [0.5, -1, 0.2]], [2.22, 1, [0, -0.025, 0], [0, 0, 0], [0.5, -1, 0.2]], [2.4, 1, [0, -0.005, 0], [0, 0, 0], [0.5, -1, 0.2]], [2.8, 1, [0, 0, 0], [0, 0, 0], [0, 0, 0]]];
const SWIM_K = [[0, [0.07, 1.93, 0.1]], [0.3, [0.38, 1.72, 0.22]], [0.55, [0.22, 1.45, 0.24]], [0.75, [0.08, 1.55, 0.12]], [1, [0.07, 1.93, 0.1]]];
// the throw: the right hand to the grenade pouch on the belt, up to the chest (pin), wind up over the shoulder, throw
const THROW_K = [[0, [-0.2, 1.02, 0.14]], [0.25, [-0.19, 0.99, 0.13]], [0.45, [-0.08, 1.3, 0.28]], [0.8, [-0.33, 1.68, -0.18]], [1.0, [-0.12, 1.62, 0.5]], [1.15, [0.02, 1.25, 0.55]], [1.6, [-0.2, 1.05, 0.15]]];
const THROW_UK = THROW_K.map(([k, v]) => [k / 1.6, v]); // keyed in seconds -> clip fraction
/** When the grenade leaves the hand, and when it is in it (s). */
export const THROW_RELEASE = 1.0;
export const THROW_HOLD = [0.25, 1.0];
// the shuriken throw: a fast flick from the chest, no pouch reach and no big windup, over in 0.7 s; the star
// leaves the hand at 0.38 s (in it from 0.12 s)
const SHURIKEN_T = 0.7;
const SHURIKEN_K = [[0, [-0.2, 1.05, 0.15]], [0.18, [-0.1, 1.3, 0.22]], [0.3, [-0.16, 1.42, 0.1]], [0.38, [-0.06, 1.42, 0.42]], [0.48, [0.02, 1.28, 0.45]], [0.7, [-0.2, 1.05, 0.15]]]
  .map(([k, v]) => [k / SHURIKEN_T, v]);
export const SHURIKEN_RELEASE = 0.38;
export const SHURIKEN_HOLD = [0.12, 0.38];

/* ---------- weapons: the rifle slung, the carbine, the knife; the flash-bang ---------- */
/** The magazine change (s, at speed 1). */
export const RELOAD_TIME = 2.8;
const PUT_T = 0.8; // putting a weapon away: the rifle slung, the carbine over the shoulder, the knife sheathed
const DRAW_T = { rifle: 1.0, secondary: 1.2, knife: 0.8 };
/** Seconds to switch to a weapon from another (put that one away, then draw this one). */
export const SWITCH_TIME = { rifle: PUT_T + DRAW_T.rifle, secondary: PUT_T + DRAW_T.secondary, knife: PUT_T + DRAW_T.knife };
/** The hand closes on the knife in drawKnife, and lets go of it in sheathKnife (s). */
export const KNIFE_T = { grab: 0.3 };
KNIFE_T.release = PUT_T * (1 - KNIFE_T.grab / DRAW_T.knife);
/** When the blade lands in stab (s). */
export const STAB_HIT = 0.36;
/** When the flash-bang leaves the hand, and when it is in it (s into throwFlash). */
export const THROW_FLASH_RELEASE = 1.0;
export const FLASH_HOLD = [0.25, 1.0];
/**
 * Rappelling: the figure faces the wall, which is `wall` m ahead of its root; rappelStart begins
 * standing on the roof `top` m above the root, and rappelEnd ends standing on the ground at the
 * root. Over a peek-over edge (peekOver, peekOverAim) the edge is `peekEdge` m ahead of the root.
 */
export const RAPPEL = { wall: 0.56, top: 1.0, peekEdge: 0.25 };
// the knife's grip in its sheath on the right thigh (blade down), as the standing hand finds it
const KNIFE_SHEATH = [-0.205, 1.0, -0.065];
const FREE_R = [-0.25, 0.97, 0.07], FREE_L = [0.25, 0.97, 0.07];
/** Hands free at his sides: where every put-away ends and every draw begins. */
function handsFree(p) {
  p.rG = p.lG = p.rH = p.lH = 0;
  p.rT = FREE_R.slice();
  p.lT = FREE_L.slice();
  return p;
}
/**
 * Putting the rifle on the back (u: 0 at the ready .. 1 slung): muzzle up in front of the right
 * shoulder, round his right side, onto the sling across the back. The left hand lets go first,
 * the right once the rifle is behind him.
 */
function holster(u) {
  const p = stance(pose0());
  const k = (a, b) => pathK([[0, a], [0.35, a], [0.65, b], [1, b]], u);
  p.cw = sm01(u / 0.35);
  p.cButt = k([-0.22, 1.0, 0.3], [-0.36, 0.95, -0.05]);
  p.cDir = k([0, 1, 0.12], [0.05, 1, -0.25]);
  p.cUp = k([0, 0, -1], [-0.7, 0, -0.7]);
  p.sling2 = sm01((u - 0.6) / 0.4);
  p.rG = p.rH = 1 - sm01((u - 0.5) / 0.3);
  p.lG = p.lH = 1 - sm01(u / 0.25);
  p.rT = FREE_R.slice();
  p.lT = FREE_L.slice();
  p.head = [0, -0.3 * env(u, 0.25, 0.45, 0.7, 0.95), 0];
  return p;
}
/** The knife fighting stance: left foot forward, knees bent, weight forward; the knife low and forward, edge down, the free hand up guarding. */
function knifeStance(p, f = 0) {
  const b = sin(f);
  p.hipsPos = [0, -0.1 - 0.008 * b, 0.03];
  p.thighL = [-0.6, 0, 0.1]; p.shinL = [0.85, 0, 0]; p.footL = [-0.25, 0, 0];
  p.thighR = [0.3, 0, -0.12]; p.shinR = [0.35, 0, 0]; p.footR = [-0.65, 0, 0];
  p.spine = [0.2, 0.1, 0]; p.chest = [0.06 + 0.015 * b, 0.06, 0]; p.neck = [-0.08, 0, 0]; p.head = [-0.2, -0.14, 0];
  p.sling2 = 1;
  p.rG = p.lG = p.rH = p.lH = 0;
  p.kW = 1; p.kDir = [0.05, 0.3, 1]; p.kEdge = [0.15, -1, 0.3];
  p.rT = [-0.15, 1.1 + 0.008 * b, 0.36]; p.lT = [0.1, 1.42 + 0.01 * sin(f + 1), 0.3];
  p.rPole = [-1, -0.7, -0.2]; p.lPole = [1, -0.8, -0.3];
  return p;
}
/** Drawing the knife (t s): the right hand down to the sheath, the knife out and up into the stance. */
function knifeDraw(t) {
  const u = t / DRAW_T.knife, g = KNIFE_T.grab / DRAW_T.knife, m = (g + 1) / 2;
  const K = knifeStance(pose0());
  const p = lerpPose(stance(pose0()), K, sm01((t - KNIFE_T.grab) / (DRAW_T.knife - KNIFE_T.grab)));
  p.sling2 = 1;
  p.rG = p.lG = p.rH = p.lH = 0;
  p.kW = sm01(t / 0.22);
  const sh = KNIFE_SHEATH;
  p.rT = pathK([[0, FREE_R], [g, sh], [m, [-0.24, 1.12, 0.14]], [1, K.rT]], u);
  p.kDir = pathK([[0, [0, -1, 0]], [g, [0, -1, 0]], [m, [0, 0.3, 1]], [1, K.kDir]], u);
  p.kEdge = pathK([[0, [0, 0, 1]], [g, [0, 0, 1]], [m, [0, -1, 0.3]], [1, K.kEdge]], u);
  p.rPole = pathK([[0, [-1, -0.45, -0.35]], [g, [-1, 0.1, -0.6]], [1, K.rPole]], u);
  p.lT = lerpA(FREE_L, K.lT, sm01((t - 0.15) / 0.6));
  p.lPole = lerpA([1, -0.5, -0.25], K.lPole, sm01((t - 0.15) / 0.6));
  return p;
}
/**
 * The pistol held on a man at arm's length (a weapon the close-combat code has him hold: ccHeld
 * 'pistol', render/closeCombat.js; sim/closeCombat.js): right arm out, the muzzle on him, the left
 * hand up guarding, light on his feet. The pistol hangs in the fist at knifeHand, so the knife's
 * two axes turn it: kDir up, kEdge (the barrel) forward.
 */
function pistolHoldPose(p, f = 0) {
  const b = sin(f);
  p.hipsPos = [0, -0.08 - 0.006 * b, 0.03];
  p.thighL = [-0.5, 0, 0.1]; p.shinL = [0.72, 0, 0]; p.footL = [-0.22, 0, 0];
  p.thighR = [0.3, 0, -0.12]; p.shinR = [0.32, 0, 0]; p.footR = [-0.6, 0, 0];
  p.spine = [0.08 + 0.01 * b, 0.12, 0]; p.chest = [0.02, 0.04, 0]; p.neck = [-0.04, 0, 0]; p.head = [-0.1, -0.1, 0];
  fistsFree(p);
  p.kW = 1; p.kDir = [0.02, 1, 0.02]; p.kEdge = [0.03, 0.03 + 0.012 * b, 1];
  p.rT = [-0.09, 1.43 + 0.008 * b, 0.52];
  p.rPole = [-1, -0.75, -0.25];
  p.lT = [0.08, 1.46 + 0.008 * sin(f + 1), 0.32];
  p.lPole = [1, -0.85, -0.25];
  return p;
}
/** The lunge: chamber the knife back, step in off the front foot and drive it in at chest height, recover. */
function stabPose(t) {
  const p = knifeStance(pose0());
  const ch = env(t, 0, 0.12, 0.16, 0.26), th = env(t, 0.16, STAB_HIT, 0.42, 0.7);
  p.rT = lerpA(lerpA(p.rT, [-0.2, 1.16, 0.2], ch), [-0.3, 1.62, 0.55], th);
  p.kDir = lerpA(p.kDir, [0.08, 0.12, 1], th);
  p.kEdge = lerpA(p.kEdge, [0.1, -1, 0.12], th);
  p.lT = lerpA(p.lT, [0.17, 1.35, 0.16], th);
  p.spine[1] += 0.2 * th - 0.08 * ch; p.chest[1] += 0.1 * th; p.head[1] -= 0.4 * th; p.spine[0] += 0.04 * th;
  p.hipsPos = [0, -0.1 - 0.07 * th, 0.03 + 0.2 * th];
  p.thighL[0] -= 0.3 * th; p.shinL[0] += 0.15 * th; p.footL[0] += 0.15 * th;
  p.thighR[0] += 0.25 * th; p.shinR[0] -= 0.1 * th; p.footR[0] -= 0.15 * th;
  return p;
}
/*
 * The sword in both hands (a knight's longsword, a samurai's katana: setSword; ai/soldier.js
 * swordFight). The blade's angle th from straight up, forward positive (0 up, π/2 level ahead,
 * past it down): its direction and its edge leading the cut. The right hand under the guard, the
 * left below it at the end of the hilt (SWORD_HILT along the blade back from the right), both
 * elbows in.
 */
const SWORD_HILT = 0.14;
function swordBlade(p, th, side = 0) {
  const d = [side, Math.cos(th), Math.sin(th)];
  const n = Math.hypot(...d);
  const k = d.map((v) => v / n);
  // the edge: the way the blade turns as th grows (forward and down), square to it
  const e = [0, -Math.sin(th), Math.cos(th)];
  const dot = e[0] * k[0] + e[1] * k[1] + e[2] * k[2];
  p.kW = 1; p.kDir = k; p.kEdge = e.map((v, i) => v - dot * k[i]);
  return k;
}
/** Both hands on the hilt: the right at r, the left SWORD_HILT back along the blade (k). */
function swordHands(p, r, k) {
  p.rG = p.lG = p.rH = p.lH = 0;
  p.sling2 = 1;
  p.rT = r.slice();
  p.lT = [r[0] - SWORD_HILT * k[0] + 0.02, r[1] - SWORD_HILT * k[1], r[2] - SWORD_HILT * k[2]];
  p.rPole = [-1, -0.6, -0.3]; p.lPole = [1, -0.6, -0.3];
  return p;
}
/** On guard (chūdan, the middle guard): square on, the right foot a little ahead, knees soft, the point at the throat of the man in front. */
function swordStance(p, f = 0) {
  const b = sin(f);
  p.hipsPos = [0, -0.07 - 0.006 * b, 0.02];
  p.thighR = [-0.42, 0, -0.06]; p.shinR = [0.6, 0, 0]; p.footR = [-0.18, 0, 0];
  p.thighL = [0.22, 0, 0.08]; p.shinL = [0.45, 0, 0]; p.footL = [-0.6, 0, 0];
  p.spine = [0.08, 0, 0]; p.chest = [0.04 + 0.01 * b, 0, 0]; p.neck = [-0.04, 0, 0]; p.head = [-0.06, 0, 0];
  const k = swordBlade(p, 0.95 + 0.02 * b);
  return swordHands(p, [-0.02, 1.07 + 0.006 * b, 0.38], k);
}
/** A cut (kesa-giri): up over the right shoulder, down across him to the left, the front foot stepping in; back on guard. */
const SWORD_CUT = [
  // t (s), blade angle, its lean (to his left +), the right hand
  [0, 0.95, 0, [-0.02, 1.07, 0.38]],
  [0.24, -0.55, -0.25, [-0.1, 1.7, 0.1]],
  [0.4, 1.55, 0.18, [0.02, 1.22, 0.58]],
  [0.5, 2.05, 0.35, [0.1, 1.0, 0.46]],
  [0.75, 0.95, 0, [-0.02, 1.07, 0.38]],
];
function swordCutPose(t) {
  const p = swordStance(pose0());
  const u = t / 0.75;
  const K = SWORD_CUT.map(([s, th, x, r]) => [s / 0.75, [th, x, ...r]]);
  const [th, x, ...r] = pathK(K, u);
  swordHands(p, r, swordBlade(p, th, x));
  const up = env(t, 0.05, 0.22, 0.26, 0.4), go = env(t, 0.26, 0.4, 0.52, 0.75);
  p.spine = [0.08 - 0.1 * up + 0.25 * go, 0.12 * up - 0.18 * go, 0];
  p.chest[0] += 0.08 * go;
  p.head = [-0.06 - 0.12 * up, 0, 0];
  p.hipsPos = [0, -0.07 - 0.06 * go, 0.02 + 0.16 * go];
  p.thighR[0] -= 0.28 * go; p.shinR[0] += 0.18 * go; p.footR[0] += 0.12 * go;
  p.thighL[0] += 0.2 * go; p.footL[0] -= 0.1 * go;
  return p;
}
/** A thrust (tsuki): the hands drawn in a little, then driven out level at the chest off a lunge; back on guard. */
function swordThrustPose(t) {
  const p = swordStance(pose0());
  const back = env(t, 0, 0.12, 0.16, 0.24), go = env(t, 0.16, 0.35, 0.42, 0.65);
  const r = [-0.02, 1.07 + 0.12 * go, 0.38 - 0.08 * back + 0.34 * go];
  swordHands(p, r, swordBlade(p, 0.95 + 0.6 * go));
  p.spine = [0.08 + 0.22 * go, 0, 0];
  p.head = [-0.06 - 0.15 * go, 0, 0];
  p.hipsPos = [0, -0.07 - 0.08 * go, 0.02 + 0.24 * go];
  p.thighR[0] -= 0.38 * go; p.shinR[0] += 0.2 * go; p.footR[0] += 0.15 * go;
  p.thighL[0] += 0.3 * go; p.shinL[0] -= 0.1 * go; p.footL[0] -= 0.15 * go;
  return p;
}
/**
 * Moving with the sword (walking, running, crouching, jumping, his idle when nobody is near):
 * the legs the clip's own, both hands on the hilt in front of the belly, the point up ("at the
 * ready, the point up": ai/weapons.js HANDLING.sword).
 */
function swordAs(name, base) {
  return (t, u) => {
    const p = base(t, u);
    const s = sin(TAU * u);
    let r = [-0.04, 1.02, 0.3], th = 0.45;
    if (name === 'walk') r = [-0.04, 1.02 + 0.01 * s, 0.3];
    else if (name === 'run') (r = [-0.05, 1.08 + 0.03 * s, 0.26]), (th = 0.35);
    else if (name === 'crouch' || name === 'jump') (r = [-0.03, 1.0, 0.36]), (th = 0.8);
    swordHands(p, r, swordBlade(p, th));
    p.lMag = 0; p.mag = 0; p.aim = 0; p.cw = 0; p.sling = 0;
    return p;
  };
}
/** With a sword in his hands: what each clip becomes (the guard for the aimed ones, the knife's strike a cut). */
const SWORD_AS = { idle: 'swordGuard', aim: 'swordGuard', shoot: 'swordGuard', knifeReady: 'swordGuard', guard: 'swordGuard', fistsUp: 'swordGuard', stab: 'swordCut', jab: 'swordCut', cross: 'swordCut', flame: 'swordGuard', reload: 'swordGuard', crouchAim: 'crouch_s', kneelAim: 'crouch_s' };
/** The clips that get a sword version (name + '_s'). */
const SWORD_MOVES = { walk: 1, run: 1, crouch: 1, jump: 1 };
// the flash-bang, underarm: the right hand to the belt, up to the chest (the pin), swing back low, bowl it
const FLASH_K = [[0, [-0.2, 1.02, 0.14]], [0.25, [-0.13, 0.97, 0.13]], [0.45, [-0.08, 1.28, 0.28]], [0.8, [-0.26, 0.86, -0.2]], [1.0, [-0.14, 0.98, 0.42]], [1.15, [-0.08, 1.2, 0.55]], [1.6, [-0.2, 1.05, 0.15]]]
  .map(([k, v]) => [k / 1.6, v]);
/*
 * The rope drill (ai/ropeTeam.js; ai/rope.js ROPE_T): lowering a rope.
 * anchorRope: down on one knee at the edge, the weapon slung, the coil off his shoulder, the rope
 * passed round the anchor low ahead (a parapet, a post, the edge), knotted (the fingers working)
 * and pulled tight. throwRope: up at the edge, the coil in both hands at the chest, swung back low
 * and thrown out and over the edge with both arms (it leaves the hands at ROPE_T.release).
 */
const ANCHOR_HANDS = [
  // t, right hand, left hand (figure space)
  [0, [-0.25, 0.97, 0.07], [0.25, 0.97, 0.07]],
  [0.35, [-0.15, 1.35, -0.05], [0.18, 1.4, 0]],
  [0.8, [-0.22, 0.35, 0.55], [0.22, 0.35, 0.55]],
  [1.3, [-0.05, 0.3, 0.6], [0.08, 0.32, 0.58]],
  [1.7, [-0.04, 0.32, 0.58], [0.06, 0.3, 0.6]],
  [2.0, [-0.1, 0.45, 0.4], [0.15, 0.6, 0.3]],
  [ROPE_T.anchor, [-0.15, 0.8, 0.3], [0.15, 0.85, 0.3]],
];
function anchorPose(t) {
  const p = droneKneel(pose0(), sm01(t / 0.45));
  handsFree(p);
  p.sling2 = 1;
  const K = (j) => ANCHOR_HANDS.map((k) => [k[0], k[j]]);
  p.rTW = pathK(K(1), t); p.lTW = pathK(K(2), t);
  const work = env(t, 1.2, 1.3, 1.7, 1.8);
  p.rTW[0] += 0.015 * work * sin(t * 20); p.lTW[2] += 0.012 * work * sin(t * 17);
  p.rW = p.lW = 1;
  p.spine = [0.2 + 0.35 * env(t, 0.5, 0.8, 1.8, 2.1), 0, 0]; p.head = [0.25, 0, 0];
  p.rPole = [-1, -0.6, -0.4]; p.lPole = [1, -0.6, -0.4];
  return p;
}
const THROW_HANDS = [
  [0, [-0.15, 1.1, 0.3], [0.15, 1.1, 0.3]],
  [0.35, [-0.12, 0.7, 0.05], [0.12, 0.7, 0.05]],
  [ROPE_T.release, [-0.12, 1.35, 0.7], [0.12, 1.35, 0.7]],
  [1.0, [-0.18, 1.1, 0.5], [0.18, 1.1, 0.5]],
  [ROPE_T.throw, [-0.25, 0.97, 0.07], [0.25, 0.97, 0.07]],
];
function throwRopePose(t) {
  const p = handsFree(stance(pose0()));
  p.sling2 = 1;
  const K = (j) => THROW_HANDS.map((k) => [k[0], k[j]]);
  p.rTW = pathK(K(1), t); p.lTW = pathK(K(2), t);
  p.rW = p.lW = 1;
  const back = env(t, 0.1, 0.35, 0.4, 0.6), thr = env(t, 0.45, ROPE_T.release, 0.85, 1.2);
  p.hipsPos = [0, -0.02 - 0.12 * back - 0.05 * thr, 0];
  p.thighR[0] -= 0.3 * back; p.thighL[0] -= 0.3 * back; p.shinR[0] += 0.5 * back + 0.1 * thr; p.shinL[0] += 0.5 * back + 0.1 * thr;
  p.spine = [0.45 * back + 0.25 * thr, 0, 0]; p.head = [0.2 + 0.2 * thr, 0, 0];
  p.rPole = [-1, -0.5, -0.3]; p.lPole = [1, -0.5, -0.3];
  return p;
}
/** On the rope: leaning back from the wall, feet flat on it; u: one bound (knees in, push off, swing out and back, land). */
function rappelPose(p, u) {
  const crouch = env(u, 0, 0.15, 0.2, 0.32), out = sin(Math.PI * sm01((u - 0.22) / 0.62)), land = env(u, 0.78, 0.86, 0.88, 1);
  const bend = crouch + 0.5 * land + 0.25 * out;
  p.hips = [-0.6 + 0.1 * out, 0, 0];
  const hz = -0.3 + 0.08 * crouch - 0.3 * out;
  p.hipsPos = [0, -0.1, hz];
  for (const [s, z] of [['R', -0.08], ['L', 0.08]]) {
    p['thigh' + s] = [-0.6 - 0.35 * bend, 0, z];
    p['shin' + s] = [0.2 + 0.7 * bend, 0, 0];
    p['foot' + s] = [-1.57 - p.hips[0] - p['thigh' + s][0] - p['shin' + s][0], 0, 0]; // soles flat on the wall
  }
  p.spine = [0.1, 0, 0]; p.chest = [0.05, 0, 0]; p.head = [0.35 + 0.2 * out, -0.5 * out, 0];
  p.sling2 = 1;
  handsFree(p);
  // the guide hand high on the rope, the brake hand low behind the hip (it eases off in the swing)
  p.lW = p.rW = 1;
  p.lTW = [0.05, 1.42, hz + 0.25];
  p.rTW = [-0.26 - 0.04 * out, 0.74, hz - 0.18 + 0.1 * out];
  p.lPole = [1, -0.5, -0.3]; p.rPole = [-1, 0, -0.5];
  return p;
}
const RAPPEL_START = (() => {
  const top = RAPPEL.top;
  const rope = (p) => {
    p.sling2 = 1;
    handsFree(p);
    p.lT = [0.06, 1.3, 0.38]; p.rT = [-0.22, 0.9, -0.15]; p.lPole = [1, -0.5, -0.3]; p.rPole = [-1, 0, -0.5];
    return p;
  };
  // standing on the roof, back to the drop; sitting back into the rope at the edge; feet onto the wall
  const k0 = rope(stance(pose0()));
  k0.hipsPos = [0, top - 0.02, 0.85];
  const k1 = rope(J({ hips: [-0.5, 0, 0], hipsPos: [0, top - 0.21, 0.25], thighR: [-0.5, 0, -0.08], thighL: [-0.5, 0, 0.08], shinR: [1.2, 0, 0], shinL: [1.2, 0, 0], footR: [-0.2, 0, 0], footL: [-0.2, 0, 0], spine: [0.15, 0, 0], head: [0.3, 0, 0] }));
  const k2 = rappelPose(pose0(), 0);
  Object.assign(k2, { hipsPos: [0, 0.35, -0.2], thighR: [-0.6, 0, -0.08], thighL: [-0.6, 0, 0.08], shinR: [0.55, 0, 0], shinL: [0.55, 0, 0], footR: [-0.92, 0, 0], footL: [-0.92, 0, 0], head: [0.4, 0, 0] });
  k2.lTW = [0.05, 1.7, -0.05]; k2.rTW = [-0.26, 1.05, -0.38];
  return [[0, k0], [0.7, k1], [1.2, k2], [1.8, rappelPose(pose0(), 0)]];
})();
const RAPPEL_END = (() => {
  const k1 = rappelPose(pose0(), 0);
  Object.assign(k1, { hips: [-0.15, 0, 0], hipsPos: [0, -0.04, -0.12], thighR: [0.05, 0, -0.08], thighL: [0.05, 0, 0.08], shinR: [0.15, 0, 0], shinL: [0.15, 0, 0], footR: [-0.05, 0, 0], footL: [-0.05, 0, 0], head: [0.2, 0, 0] });
  k1.lTW = [0.05, 1.42, 0.12]; k1.rTW = [-0.26, 0.85, -0.22];
  // unclipping: both hands at the harness, eyes on it
  const k2 = handsFree(stance(pose0()));
  Object.assign(k2, { sling2: 1, head: [0.4, 0, 0], lT: [0.05, 0.96, 0.21], rT: [-0.05, 0.96, 0.21], lPole: [1, -0.6, -0.4], rPole: [-1, -0.6, -0.4] });
  const k3 = handsFree(stance(pose0()));
  k3.sling2 = 1;
  return [[0, rappelPose(pose0(), 0)], [0.6, k1], [1.0, k2], [1.4, k3]];
})();
/*
 * Fast rope, zipline (ai/rope.js FAST, ZIP: the root is his feet; the rope runs down in front of
 * the chest ROPE_FRONT m ahead, a cable ROPE_HANG m over the root). The rifle slung on the back.
 */
export const ROPE_FRONT = FAST.front, ROPE_HANG = ZIP.hang, ROPE_GRIP = FAST.grip;
/** Fast-roping (u: one cycle): both hands on the rope in front of the face, the left above, knees up and the rope clamped between the boots; the grip eases and clamps, the body sways a little. */
function fastRopePose(p, u) {
  const f = TAU * u, s = sin(f), z = ROPE_FRONT;
  p.sling2 = 1;
  handsFree(p);
  // (squatting on the rope: the boots at the root, so they meet the ground as he lands)
  p.hipsPos = [0, -0.32 + 0.015 * s, -0.04];
  p.hips = [-0.12, 0.04 * s, 0];
  p.spine = [0.08, 0, 0]; p.chest = [0.04, 0, 0]; p.neck = [0.1, 0, 0]; p.head = [0.32 + 0.04 * s, 0.15 * sin(f * 0.5), 0];
  // the feet round the rope: the right instep under it, the left boot pressing on it from above
  p.thighR = [-0.75, 0, -0.03]; p.shinR = [1.05, 0, 0]; p.footR = [0.25, 0, 0];
  p.thighL = [-0.95, 0, 0.06]; p.shinL = [1.25, 0, 0]; p.footL = [0.1, 0, 0];
  p.lW = p.rW = 1;
  p.lTW = [0.03, ROPE_GRIP + 0.02 * s, z]; p.rTW = [-0.04, ROPE_GRIP - 0.26 - 0.02 * s, z];
  p.lPole = [1, -0.6, -0.2]; p.rPole = [-1, -0.6, -0.2];
  return p;
}
/** On the zipline: hanging from the pulley by both hands overhead, knees a little up, swaying along the cable. */
function ziplinePose(p, u) {
  const f = TAU * u, s = sin(f);
  p.sling2 = 1;
  handsFree(p);
  p.hips = [-0.25 + 0.06 * s, 0, 0];
  // (the knees up: the boots just over the root, so they meet the ground as he lets go)
  p.hipsPos = [0, -0.22, -0.06 * s];
  p.spine = [0.05, 0, 0]; p.chest = [-0.08, 0, 0]; p.neck = [0.05, 0, 0]; p.head = [-0.12, 0, 0];
  p.thighR = [-0.45, 0, -0.05]; p.shinR = [0.75, 0, 0]; p.footR = [0.35, 0, 0];
  p.thighL = [-0.55, 0, 0.05]; p.shinL = [0.85, 0, 0]; p.footL = [0.35, 0, 0];
  p.lW = p.rW = 1;
  p.lTW = [0.06, ROPE_HANG - 0.07, 0.02]; p.rTW = [-0.06, ROPE_HANG - 0.07, -0.02];
  p.lPole = [1, 0, 0.3]; p.rPole = [-1, 0, 0.3];
  return p;
}
/** Hand over hand along a cable too flat to run down: one hand reaching forward while the other pulls, the body swinging under. */
function zipHandPose(p, u) {
  ziplinePose(p, 0);
  // each hand: half a cycle gripping (sliding back as he goes forward), half reaching forward again
  const hand = (ph) => {
    const v = (u + ph) % 1;
    return v < 0.5 ? [0.25 - v, ROPE_HANG - 0.07] : [-0.25 + (v - 0.5) * 1.0, ROPE_HANG - 0.1 - 0.06 * sin(TAU * (v - 0.5))];
  };
  const [lz, ly] = hand(0), [rz, ry] = hand(0.5);
  p.lTW = [0.06, ly, lz]; p.rTW = [-0.06, ry, rz];
  p.hips[1] = 0.12 * sin(TAU * u * 2);
  p.chest[1] = -0.1 * sin(TAU * u * 2);
  p.thighR[0] = -0.3 - 0.2 * sin(TAU * u); p.thighL[0] = -0.3 + 0.2 * sin(TAU * u);
  return p;
}
/** Falling off a rope: arms flung up, legs bent and kicking. */
function ropeFallPose(p, u) {
  const f = TAU * u, s = sin(f);
  p.sling2 = 1;
  handsFree(p);
  p.hips = [-0.3, 0, 0.1 * s]; p.spine = [-0.15, 0, 0]; p.chest = [-0.1, 0.1 * s, 0]; p.head = [-0.3, 0, 0];
  p.thighR = [-0.6 - 0.4 * s, 0, -0.15]; p.shinR = [0.9 + 0.3 * s, 0, 0]; p.footR = [0.2, 0, 0];
  p.thighL = [-0.6 + 0.4 * s, 0, 0.15]; p.shinL = [0.9 - 0.3 * s, 0, 0]; p.footL = [0.2, 0, 0];
  p.lT = [0.45, 1.75 + 0.1 * s, 0.1]; p.rT = [-0.45, 1.75 - 0.1 * s, 0.1];
  p.lPole = [1, -0.3, -0.5]; p.rPole = [-1, -0.3, -0.5];
  return p;
}
/** Prone at an edge, head and shoulders out over it, looking down (about 60 degrees); aim: the rifle down at the shoulder too. */
function peek(p, f, aim) {
  prone(p);
  p.spine = [0.25, 0.04 * sin(f), 0]; p.chest = [0.35, 0, 0]; p.neck = [-0.2, 0, 0];
  p.head = [-0.8 + (aim ? 0 : 0.06 * sin(2 * f)), aim ? 0.12 : 0.35 * sin(f), 0];
  p.cButt = aim ? [-0.13, 1.3, -0.03] : [-0.1, 1.24, 0.02];
  p.cDir = aim ? [0.04, 1, 0.48] : [0.08, 1, 0.12];
  p.wOff = aim ? [0.003 * sin(f), 0, 0.002 * sin(2 * f)] : [0, 0, 0];
  return p;
}

/* ---------- parkour: vaults, climbs, drops, the slide into cover (ai/parkour.js) ---------- */
/**
 * A parkour clip from key poses laid out in the obstacle's frame (z forward from where the move
 * starts, y up from the floor it starts on, for the move's nominal obstacle: ai/parkour.js
 * MOVES[kind].geo). Each key: [t (s), pose, { hp: [x, y, z] the hips there (absolute in that
 * frame), lp / rp: [x, y, z] a hand planted there (figure space, absolute too) }]. The poses are
 * blended smoothly (monotone cubic per channel) and the root's path (ai/parkour.js rootAt) is
 * taken off, so the clip plays on a root that the AI (or the rig stage) carries along that path;
 * over a higher or lower obstacle the root path changes and the body goes with it.
 */
function pkClip(kind, build) {
  let keys = null, RF, RU;
  return (t) => {
    if (!keys) {
      const R = rootKeys(kind);
      RF = R.map((k) => [k[0], k[1]]);
      RU = R.map((k) => [k[0], k[2]]);
      keys = build().map(([kt, p, o = {}]) => {
        if (o.hp) p.hipsPos = [o.hp[0], o.hp[1] - REST.hips.y, o.hp[2]];
        if (o.lp) (p.lTW = o.lp.slice()), (p.lW = o.lw ?? 1);
        if (o.rp) (p.rTW = o.rp.slice()), (p.rW = o.rw ?? 1);
        if (o.lf) (p.lFT = o.lf.slice()), (p.lFW = o.lfw ?? 1);
        if (o.rf) (p.rFT = o.rf.slice()), (p.rFW = o.rfw ?? 1);
        if (o.lk) p.lKnee = o.lk.slice();
        if (o.rk) p.rKnee = o.rk.slice();
        return [kt, p];
      });
      // a hand (or foot) not placed at a key keeps the nearest place (so it blends in and out there)
      for (const [s, T, W] of [['l', 'TW', 'W'], ['r', 'TW', 'W'], ['l', 'FT', 'FW'], ['r', 'FT', 'FW']]) {
        const planted = keys.filter(([, p]) => p[s + W] > 0);
        for (const [kt, p] of keys)
          if (!(p[s + W] > 0) && planted.length) {
            const n = planted.reduce((a, b) => (Math.abs(b[0] - kt) < Math.abs(a[0] - kt) ? b : a));
            p[s + T] = n[1][s + T].slice();
          }
      }
    }
    const p = pose0();
    for (const k in p) {
      if (Array.isArray(p[k])) p[k] = p[k].map((_, i) => mono(keys.map(([kt, kp]) => [kt, kp[k][i]]), t));
      else p[k] = mono(keys.map(([kt, kp]) => [kt, kp[k]]), t);
    }
    const u = t / PK_MOVES[kind].dur, f = mono(RF, u), up = mono(RU, u);
    p.hipsPos = [p.hipsPos[0], p.hipsPos[1] - up, p.hipsPos[2] - f];
    p.lTW = [p.lTW[0], p.lTW[1] - up, p.lTW[2] - f];
    p.rTW = [p.rTW[0], p.rTW[1] - up, p.rTW[2] - f];
    p.lFT = [p.lFT[0], p.lFT[1] - up, p.lFT[2] - f];
    p.rFT = [p.rFT[0], p.rFT[1] - up, p.rFT[2] - f];
    return p;
  };
}
/** Key-pose helpers: a base pose with changes; the hips where the base had them, moved to z (and up y). */
const PK = (base, o) => Object.assign(base, o);
const runAt = (u) => CLIPS.run[1](0, u);
const walkAt = (u) => CLIPS.walk[1](0, u);
const HY = REST.hips.y; // the hips' height standing
// the rifle in the right hand alone (the left is free to plant): run-style carry, muzzle low
const ONE_HAND = { lG: 0, lH: 0, rG: 1, rH: 1, wOff: [0.0, 0.0, 0.03], wRot: [0.25, 0.05, 0.08] };
// both hands free, the rifle swung onto the back on its sling
const SLUNG = { sling: 1, lG: 0, lH: 0, rG: 0, rH: 0 };
const flat = (p, s) => (p['foot' + s] = [-(p.hips[0] + p['thigh' + s][0] + p['shin' + s][0]), 0, 0]);
const legs = (p, tr, sr, tl, sl, zr = 0, zl = 0) => {
  p.thighR = [tr, 0, zr]; p.shinR = [sr, 0, 0]; p.thighL = [tl, 0, zl]; p.shinL = [sl, 0, 0];
  flat(p, 'R'); flat(p, 'L');
  return p;
};
const PK_KEYS = {
  // speed vault: run in, plant the left hand on the top, the legs tucked and swung over it on the
  // right side (clear of it: the feet never touch it), the rifle in the right hand out for
  // balance, land on the right foot and run on. The feet are placed (lf / rf: the ankles, in the
  // obstacle's frame, its top at h 0.9 from z 0.7 to 1.1) so the legs go over the top, not through it.
  vaultSpeed: () => [
    [0, runAt(0), { hp: [0, HY - 0.05, 0] }],
    [0.21, PK(legs(J({ ...ONE_HAND, spine: [0.45, 0, 0], head: [-0.3, 0, 0], lPole: [1, 0.2, -0.6] }), 0.4, 0.35, -1.2, 1.3, 0, 0.1), {}),
      { hp: [0, HY - 0.12, 0.38], lp: [0.12, 0.93, 0.82], lw: 0.85, rf: [-0.1, 0.1, 0.36], lf: [0.1, 0.32, 0.12], rk: [-0.15, 0, 1], lk: [0.15, 0, 1] }],
    [0.265, PK(legs(J({ ...ONE_HAND, hips: [0.03, 0.12, -0.1], spine: [0.4, 0, 0], head: [-0.25, -0.1, 0], lPole: [1, 0.3, -0.5] }), -0.6, 1.2, -0.9, 1.4, -0.2, 0), {}),
      { hp: [-0.04, 1.04, 0.48], lp: [0.12, 0.93, 0.82], rf: [-0.18, 0.62, 0.36], lf: [-0.02, 0.78, 0.36], rk: [-0.6, 0.8, 0.2], lk: [-0.6, 0.8, 0.2] }],
    [0.32, PK(legs(J({ ...ONE_HAND, hips: [0.05, 0.25, -0.2], spine: [0.35, 0, -0.05], head: [-0.2, -0.2, 0.05], lPole: [1, 0.3, -0.4] }), -1.2, 1.4, -1.3, 1.5, -0.4, -0.2), {}),
      { hp: [-0.08, 1.24, 0.6], lp: [0.12, 0.93, 0.82], rf: [-0.32, 1.2, 0.56], lf: [-0.16, 1.28, 0.6], rk: [-1, 0.4, 0.2], lk: [-1, 0.4, 0.2] }],
    [0.42, PK(legs(J({ ...ONE_HAND, hips: [0.1, 0.45, -0.35], spine: [0.25, 0, -0.1], head: [-0.1, -0.35, 0.1], lPole: [1, 0.3, -0.4], wOff: [-0.05, 0.08, 0.05] }), -1.4, 1.2, -1.3, 1.4, -0.6, -0.35), {}),
      { hp: [-0.15, 1.24, 0.92], lp: [0.12, 0.93, 0.82], rf: [-0.48, 1.14, 0.9], lf: [-0.3, 1.2, 1.0], rk: [-1, 0.3, 0.4], lk: [-1, 0.3, 0.4] }],
    [0.52, PK(legs(J({ ...ONE_HAND, hips: [0.08, 0.3, -0.2], spine: [0.25, 0, -0.05], head: [-0.15, -0.2, 0.05], lPole: [1, 0.3, -0.4] }), -1.0, 1.0, -1.0, 1.2, -0.3, -0.2), {}),
      { hp: [-0.1, 1.16, 1.18], lp: [0.12, 0.93, 0.82], lw: 0.4, rf: [-0.35, 0.95, 1.3], lf: [-0.2, 1.08, 1.32], rk: [-0.5, 0, 1], lk: [-0.5, 0, 1] }],
    [0.64, PK(legs(J({ ...ONE_HAND, hips: [0.05, 0.15, 0], spine: [0.3, 0, 0], head: [-0.2, 0, 0], lT: [0.3, 1.2, 0.25], lPole: [1, -0.2, -1] }), -0.6, 0.6, 0.1, 0.9, -0.05, 0.1), {}),
      { hp: [0, HY - 0.1, 1.5], rf: [-0.12, 0.1, 1.56], lf: [0.05, 0.45, 1.4], rk: [-0.15, 0, 1], lk: [0.15, 0, 1] }],
    [0.78, PK(legs(J({ ...ONE_HAND, spine: [0.25, 0, 0], head: [-0.15, 0, 0] }), -0.2, 0.4, 0.3, 0.5), {}),
      { hp: [0, HY - 0.08, 1.68], rf: [-0.1, 0.1, 1.58], rfw: 0.6, lfw: 0 }],
    [0.95, runAt(0.5), { hp: [0, HY - 0.05, 1.9] }],
  ],
  // side vault (a safety vault): slower and upright, the left hand on the top and the right foot
  // on it beside the hand, the left leg swung over between them, down off it on the far side; the
  // rifle held off to the side in the right hand (its top at h 0.9 from z 0.6 to 1.0)
  vaultSide: () => [
    [0, walkAt(0), { hp: [0, HY, 0] }],
    [0.16, PK(legs(J({ ...ONE_HAND, spine: [0.25, 0, 0], head: [-0.2, 0, 0], lPole: [1, 0.2, -0.6] }), 0.3, 0.4, -0.3, 0.2), {}),
      { hp: [0, HY - 0.06, 0.18], lf: [0.1, 0.1, 0.2], rf: [-0.1, 0.28, 0.04], rfw: 0.6 }],
    [0.3, PK(legs(J({ ...ONE_HAND, spine: [0.45, 0, 0], head: [-0.3, 0, 0], lPole: [1, 0.2, -0.6] }), -1.5, 1.6, -0.1, 0.3), {}),
      { hp: [0, 1.1, 0.15], lp: [0.15, 0.93, 0.72], lw: 0.8, lf: [0.1, 0.26, 0.2], rf: [-0.1, 1.04, 0.34], rk: [-0.1, 1, 0.2] }],
    [0.44, PK(legs(J({ ...ONE_HAND, spine: [0.5, 0, 0], head: [-0.35, 0, 0], lPole: [1, 0.3, -0.4] }), -1.3, 1.9, -0.2, 0.6), {}),
      { hp: [0, 1.32, 0.52], lp: [0.15, 0.93, 0.72], rf: [-0.1, 1.02, 0.72], rk: [-0.1, 0.6, 0.8], lf: [0.12, 0.56, 0.26] }],
    [0.53, PK(legs(J({ ...ONE_HAND, spine: [0.45, -0.05, 0], head: [-0.3, -0.1, 0], lPole: [1, 0.3, -0.4] }), -1.2, 1.8, -1.5, 1.6), {}),
      { hp: [0, 1.44, 0.64], lp: [0.15, 0.93, 0.72], rf: [-0.1, 1.0, 0.73], rk: [-0.1, 0.3, 1], lf: [0.16, 1.14, 0.4], lk: [0.3, 0.8, 0.5] }],
    [0.64, PK(legs(J({ ...ONE_HAND, hips: [0, -0.3, 0], spine: [0.3, -0.1, 0], head: [-0.2, -0.2, 0], lPole: [1, 0.4, -0.2], wOff: [-0.06, 0.1, 0.04] }), -1.0, 1.4, -1.6, 1.0), {}),
      { hp: [0, 1.5, 0.82], lp: [0.15, 0.93, 0.72], rf: [-0.1, 1.0, 0.74], rk: [-0.15, 0, 1], lf: [0.2, 1.17, 0.9], lk: [0.4, 0.3, 1] }],
    [0.78, PK(legs(J({ ...ONE_HAND, spine: [0.25, -0.1, 0], head: [-0.15, -0.1, 0] }), -0.6, 1.4, -0.6, 0.6), {}),
      { hp: [0, 1.38, 1.04], lp: [0.15, 0.93, 0.72], lw: 0.3, rf: [-0.1, 1.0, 0.78], rk: [-0.15, 0.7, 0.7], lf: [0.15, 0.95, 1.3], lk: [0.15, 0, 1] }],
    [0.9, PK(legs(J({ ...ONE_HAND, spine: [0.2, 0, 0], head: [-0.1, 0, 0] }), -0.4, 1.2, -0.2, 0.4), {}),
      { hp: [0, 1.04, 1.28], rf: [-0.1, 1.12, 0.94], rk: [-0.15, 0.5, 0.8], lf: [0.12, 0.1, 1.36] }],
    [1.02, PK(legs(J({ ...ONE_HAND, spine: [0.15, 0, 0] }), -0.6, 0.9, 0.1, 0.2), {}),
      { hp: [0, HY - 0.06, 1.52], rf: [-0.12, 0.72, 1.6], rfw: 0.7, lf: [0.12, 0.1, 1.38] }],
    [1.15, walkAt(0.5), { hp: [0, HY, 1.8] }],
  ],
  // the step vault: up onto the top with the right foot (the left arm out for balance), the left
  // leg swung over it, down onto the left foot on the far side, the right foot after (its top at
  // h 0.6 from z 0.5 to 0.8)
  vaultStep: () => [
    [0, walkAt(0), { hp: [0, HY, 0] }],
    [0.145, PK(legs(J({ ...ONE_HAND, spine: [0.25, 0, 0], head: [-0.2, 0, 0], lT: [0.35, 1.15, 0.3] }), -0.9, 1.1, 0.2, 0.2), {}),
      { hp: [0, HY - 0.03, 0.2], lf: [0.1, 0.1, 0.2], rf: [-0.1, 0.72, 0.28], rk: [-0.1, 0.8, 0.6] }],
    [0.26, PK(legs(J({ ...ONE_HAND, spine: [0.35, 0, 0], head: [-0.25, 0, 0], lT: [0.4, 1.2, 0.35] }), -1.4, 1.8, 0.3, 0.3), {}),
      { hp: [0, 1.02, 0.4], lf: [0.1, 0.16, 0.24], lk: [0.1, 0.6, 0.8], rf: [-0.1, 0.71, 0.62], rk: [-0.1, 0.5, 0.8] }],
    [0.37, PK(legs(J({ ...ONE_HAND, spine: [0.3, 0, 0], head: [-0.2, 0, 0], lT: [0.45, 1.3, 0.3] }), -0.8, 1.0, 0.2, 1.4), {}),
      { hp: [0, 1.34, 0.6], lf: [0.12, 0.9, 0.3], lk: [0.1, 0.9, 0.4], rf: [-0.1, 0.7, 0.62], rk: [-0.15, 0, 1] }],
    [0.48, PK(legs(J({ ...ONE_HAND, spine: [0.2, 0, 0], head: [-0.15, 0, 0], lT: [0.45, 1.3, 0.35] }), -0.4, 0.6, -1.2, 1.2), {}),
      { hp: [0, 1.4, 0.72], lf: [0.12, 0.95, 0.75], lk: [0.15, 0.3, 1], rf: [-0.1, 0.7, 0.62] }],
    [0.58, PK(legs(J({ ...ONE_HAND, spine: [0.2, 0, 0], head: [-0.1, 0, 0], lT: [0.4, 1.25, 0.4] }), 0.2, 0.6, -0.8, 0.5), {}),
      { hp: [0, 1.22, 0.92], lf: [0.12, 0.42, 1.08], rf: [-0.1, 0.7, 0.64] }],
    [0.66, PK(legs(J({ ...ONE_HAND, spine: [0.2, 0, 0], head: [-0.1, 0, 0] }), 0.5, 0.9, -0.3, 0.2), {}),
      { hp: [0, 0.98, 1.06], lf: [0.1, 0.1, 1.12], lk: [0.15, 0, 1], rf: [-0.1, 0.8, 0.74], rk: [-0.15, 0.6, 0.8] }],
    [0.765, PK(legs(J({ ...ONE_HAND, spine: [0.15, 0, 0] }), -0.7, 1.1, 0.1, 0.2), {}),
      { hp: [0, HY - 0.05, 1.22], lf: [0.1, 0.1, 1.14], rf: [-0.1, 0.7, 1.12], rk: [-0.15, 0.3, 1], rfw: 0.8 }],
    [0.85, walkAt(0.5), { hp: [0, HY, 1.4] }],
  ],
  // jump climb: run in, the rifle swung onto the back, a step up the wall, both hands on the
  // edge, pull up, the right knee onto the top, stand up and the rifle comes back round
  climbJump: () => [
    [0, runAt(0), { hp: [0, HY - 0.05, 0] }],
    [0.25, PK(legs(J({ sling: 0.6, lG: 0, lH: 0, rG: 0.3, rH: 0.3, spine: [0.3, 0, 0], lT: [0.25, 1.0, -0.15], rT: [-0.25, 1.0, -0.15] }), 0.4, 0.6, -0.9, 0.9), {}),
      { hp: [0, HY - 0.12, 0.42], rf: [-0.1, 0.1, 0.4], lf: [0.1, 0.38, 0.55] }],
    [0.45, PK(legs(J({ ...SLUNG, spine: [0.05, 0, 0], head: [-0.5, 0, 0], lPole: [1, -0.3, -0.4], rPole: [-1, -0.3, -0.4] }), 0.2, 0.8, -1.5, 1.3, 0, 0.1), {}),
      { hp: [0, 1.25, 0.4], lp: [0.22, 2.0, 0.75], rp: [-0.22, 2.0, 0.75], lf: [0.12, 0.62, 0.72], lk: [0.3, 0.3, 1], rf: [-0.1, 0.42, 0.22] }],
    [0.65, PK(legs(J({ ...SLUNG, spine: [0.1, 0, 0], head: [-0.3, 0, 0], lPole: [1, -0.5, -0.3], rPole: [-1, -0.5, -0.3] }), -0.3, 0.8, -1.0, 1.4), {}),
      { hp: [0, 1.38, 0.56], lp: [0.22, 1.83, 0.95], rp: [-0.22, 1.83, 0.95], lf: [0.14, 0.8, 0.72], lk: [0.8, -0.2, 0.5], rf: [-0.14, 0.72, 0.7], rk: [-0.8, -0.2, 0.5] }],
    [0.95, PK(legs(J({ ...SLUNG, spine: [0.25, 0, 0], head: [-0.2, 0, 0], lPole: [1, -0.6, -0.2], rPole: [-1, -0.6, -0.2] }), -0.9, 1.3, -0.9, 1.3, -0.08, 0.08), {}),
      { hp: [0, 1.5, 0.56], lp: [0.22, 1.83, 0.95], rp: [-0.22, 1.83, 0.95], lf: [0.16, 0.95, 0.72], lk: [0.8, -0.3, 0.4], rf: [-0.16, 0.85, 0.72], rk: [-0.8, -0.3, 0.4] }],
    [1.08, PK(legs(J({ ...SLUNG, spine: [0.5, 0, 0], head: [-0.4, 0, 0], lPole: [1, -0.4, -0.4], rPole: [-1, -0.4, -0.4] }), -1.2, 1.6, -0.6, 1.1, -0.1, 0.05), {}),
      { hp: [0, 1.84, 0.64], lp: [0.22, 1.83, 0.95], rp: [-0.22, 1.83, 0.95], lf: [0.16, 1.14, 0.72], lk: [0.8, -0.3, 0.4], rf: [-0.14, 1.66, 0.64], rk: [-0.3, 1, 0.1] }],
    [1.2, PK(legs(J({ ...SLUNG, spine: [0.75, 0, 0], head: [-0.6, 0, 0], lPole: [1, -0.2, -0.6], rPole: [-1, -0.2, -0.6] }), -1.6, 1.9, -0.3, 0.8, -0.1, 0), {}),
      { hp: [0, 2.16, 0.75], lp: [0.22, 1.83, 0.95], rp: [-0.22, 1.83, 0.95], lf: [0.15, 1.34, 0.72], lk: [0.8, -0.2, 0.2], rf: [-0.1, 1.98, 0.66], rk: [-0.1, -0.2, 1] }],
    [1.35, PK(legs(J({ ...SLUNG, spine: [0.65, 0, 0], head: [-0.5, 0, 0] }), -1.4, 1.9, -0.9, 1.4), {}),
      { hp: [0, 2.22, 0.92], lp: [0.22, 1.83, 0.95], rp: [-0.22, 1.83, 0.95], lf: [0.15, 2.04, 0.68], lk: [0.4, 0.6, 0.6], rf: [-0.1, 1.92, 0.78], rk: [-0.1, 0.2, 1] }],
    [1.5, PK(legs(J({ ...SLUNG, spine: [0.6, 0, 0], head: [-0.4, 0, 0] }), -1.3, 1.9, -0.6, 1.6), {}),
      { hp: [0, 1.8 + 0.55, 1.05], lp: [0.22, 1.83, 0.95], rp: [-0.22, 1.83, 0.95], lw: 0.5, rw: 0.5, lf: [0.12, 1.92, 1.12], lk: [0.15, 0.3, 1], rf: [-0.1, 1.9, 1.02], rk: [-0.15, 0.3, 1] }],
    [1.9, stance(pose0()), { hp: [0, 1.8 + HY - 0.02, 1.4] }],
  ],
  // mantle from a standstill: the rifle onto the back, hands on the edge, a little jump, press
  // up over the hands, the right knee on top, stand
  mantle: () => [
    [0, stance(pose0()), { hp: [0, HY - 0.02, 0] }],
    [0.3, PK(legs(J({ ...SLUNG, spine: [0.2, 0, 0], head: [-0.2, 0, 0] }), -0.35, 0.6, -0.35, 0.6), {}),
      { hp: [0, HY - 0.12, 0.0], lp: [0.22, 1.33, 0.36], rp: [-0.22, 1.33, 0.36], lf: [0.12, 0.1, -0.02], rf: [-0.12, 0.1, -0.02] }],
    [0.55, PK(legs(J({ ...SLUNG, spine: [0.2, 0, 0], head: [-0.2, 0, 0], lPole: [1, -0.6, -0.2], rPole: [-1, -0.6, -0.2] }), -0.4, 0.9, -0.4, 0.9), {}),
      { hp: [0, 1.35, 0.02], lp: [0.22, 1.33, 0.36], rp: [-0.22, 1.33, 0.36], lf: [0.14, 0.62, 0.1], lk: [0.8, -0.3, 0.4], rf: [-0.14, 0.56, 0.1], rk: [-0.8, -0.3, 0.4] }],
    [0.85, PK(legs(J({ ...SLUNG, spine: [0.65, 0, 0], head: [-0.5, 0, 0], lPole: [1, 0, -0.6], rPole: [-1, 0, -0.6] }), -0.2, 0.6, -0.2, 0.6), {}),
      { hp: [0, 1.65, 0.15], lp: [0.22, 1.33, 0.36], rp: [-0.22, 1.33, 0.36], lf: [0.15, 0.86, 0.1], lk: [0.8, -0.3, 0.3], rf: [-0.14, 1.02, 0.1], rk: [-0.8, -0.1, 0.3] }],
    [1.1, PK(legs(J({ ...SLUNG, spine: [0.75, 0, 0], head: [-0.6, 0, 0] }), -1.6, 2.0, -0.2, 0.6, -0.1, 0), {}),
      { hp: [0, 1.8, 0.4], lp: [0.22, 1.33, 0.36], rp: [-0.22, 1.33, 0.36], lf: [0.15, 1.02, 0.11], lk: [0.8, -0.2, 0.2], rf: [-0.1, 1.44, 0.18], rk: [-0.1, -0.2, 1] }],
    [1.22, PK(legs(J({ ...SLUNG, spine: [0.6, 0, 0], head: [-0.45, 0, 0] }), -1.3, 1.9, -0.9, 1.6, -0.1, 0), {}),
      { hp: [0, 1.9, 0.48], lp: [0.22, 1.33, 0.36], rp: [-0.22, 1.33, 0.36], lf: [0.15, 1.52, 0.1], lk: [0.4, 0.6, 0.6], rf: [-0.1, 1.42, 0.3], rk: [-0.1, 0.2, 1] }],
    [1.35, PK(legs(J({ ...SLUNG, spine: [0.4, 0, 0], head: [-0.3, 0, 0] }), -1.0, 1.6, -0.9, 1.6), {}),
      { hp: [0, 1.3 + 0.7, 0.55], lp: [0.22, 1.33, 0.36], rp: [-0.22, 1.33, 0.36], lw: 0.3, rw: 0.3, lf: [0.12, 1.43, 0.52], lk: [0.15, 0.3, 1], rf: [-0.1, 1.4, 0.62], rk: [-0.15, 0.3, 1] }],
    [1.7, stance(pose0()), { hp: [0, 1.3 + HY - 0.02, 0.8] }],
  ],
  // off a ledge: step off, the left arm out for balance, land on both feet and sink into it
  dropDown: () => [
    [0, walkAt(0), { hp: [0, HY, 0] }],
    [0.2, PK(legs(J({ ...ONE_HAND, lT: [0.45, 1.25, 0.2], lPole: [1, -0.2, -0.6] }), -0.6, 0.5, 0.15, 0.3), {}), { hp: [0, HY - 0.05, 0.2], rf: [-0.1, 0.16, 0.44], lf: [0.1, 0.1, 0.04] }],
    // (the back foot off the edge: up first, then forward over it, so it does not drag through it)
    [0.3, PK(legs(J({ ...ONE_HAND, lT: [0.45, 1.4, 0.18], lPole: [1, -0.1, -0.6] }), -0.5, 0.5, 0, 0.8), {}), { hp: [0, HY - 0.25, 0.32], rf: [-0.1, -0.05, 0.5], lf: [0.1, 0.2, 0.24] }],
    [0.4, PK(J({ ...ONE_HAND, lT: [0.45, 1.5, 0.15], lPole: [1, 0, -0.6], thighR: [-0.3, 0, -0.05], thighL: [-0.3, 0, 0.05], shinR: [0.5, 0, 0], shinL: [0.5, 0, 0], footR: [0.2, 0, 0], footL: [0.2, 0, 0] }), {}),
      { hp: [0, HY - 0.55, 0.42], rf: [-0.1, -0.4, 0.5], lf: [0.1, -0.35, 0.46], rfw: 0.5, lfw: 0.5 }],
    [0.56, PK(legs(J({ ...ONE_HAND, spine: [0.35, 0, 0], head: [-0.25, 0, 0], lT: [0.4, 1.3, 0.3], lPole: [1, -0.2, -0.6] }), -0.7, 1.2, -0.7, 1.2, -0.1, 0.1), {}),
      { hp: [0, -1.4 + 0.75, 0.6] }],
    [0.7, PK(legs(J({ ...ONE_HAND, spine: [0.45, 0, 0], head: [-0.3, 0, 0], lT: [0.3, 0.85, 0.4], lPole: [1, -0.2, -0.6] }), -1.1, 1.9, -1.1, 1.9, -0.12, 0.12), {}),
      { hp: [0, -1.4 + 0.55, 0.68] }],
    [0.9, stance(pose0()), { hp: [0, -1.4 + HY - 0.02, 0.8] }],
  ],
  // a long drop: land, dive forward into a roll over the back, come up on the feet, rifle tucked in
  dropRoll: () => {
    const tuck = (p, a, th = -1.9, sh = 2.2) => PK(J({ hips: [a, 0, 0], spine: [0.6, 0, 0], chest: [0.3, 0, 0], head: [0.7, 0, 0], thighR: [th, 0, -0.1], thighL: [th, 0, 0.1], shinR: [sh, 0, 0], shinL: [sh, 0, 0], footR: [-0.4, 0, 0], footL: [-0.4, 0, 0], wOff: [0, 0.05, -0.08] }), p);
    return [
      [0, walkAt(0), { hp: [0, HY, 0] }],
      [0.16, PK(legs(J({ ...ONE_HAND, lT: [0.45, 1.3, 0.2] }), -0.6, 0.5, 0.15, 0.3), {}), { hp: [0, HY - 0.05, 0.2], rf: [-0.1, 0.16, 0.44], lf: [0.1, 0.1, 0.04] }],
      [0.25, PK(legs(J({ ...ONE_HAND, lT: [0.45, 1.4, 0.18] }), -0.5, 0.5, 0, 0.8), {}), { hp: [0, HY - 0.3, 0.32], rf: [-0.1, -0.1, 0.5], lf: [0.1, 0.2, 0.24] }],
      [0.35, PK(J({ ...ONE_HAND, lT: [0.45, 1.5, 0.15], thighR: [-0.3, 0, -0.05], thighL: [-0.3, 0, 0.05], shinR: [0.5, 0, 0], shinL: [0.5, 0, 0], footR: [0.2, 0, 0], footL: [0.2, 0, 0] }), {}), { hp: [0, HY - 0.9, 0.45], rf: [-0.1, -0.75, 0.52], lf: [0.1, -0.7, 0.5], rfw: 0.5, lfw: 0.5 }],
      [0.54, PK(legs(J({ hips: [0.2, 0, 0], spine: [0.6, 0, 0], head: [-0.4, 0, 0] }), -1.2, 1.9, -1.2, 1.9, -0.12, 0.12), {}), { hp: [0, -2.6 + 0.6, 0.65] }],
      [0.7, tuck({}, 1.2, -1.6, 2.0), { hp: [0, -2.6 + 0.45, 0.95] }],
      [0.82, tuck({}, 3.0), { hp: [0, -2.6 + 0.5, 1.3] }],
      [0.96, tuck({}, 4.8), { hp: [0, -2.6 + 0.45, 1.6] }],
      [1.1, tuck({ head: [0.2, 0, 0], spine: [0.5, 0, 0] }, 6.0, -1.4, 2.0), { hp: [0, -2.6 + 0.55, 1.85] }],
      [1.3, PK(legs(J({ hips: [6.283 + 0.15, 0, 0], spine: [0.4, 0, 0], head: [-0.3, 0, 0] }), -1.0, 1.6, -1.0, 1.6, -0.1, 0.1), {}), { hp: [0, -2.6 + 0.7, 1.95] }],
      [1.6, PK(stance(pose0()), { hips: [6.283, 0, 0] }), { hp: [0, -2.6 + HY - 0.02, 2.0] }],
    ];
  },
  // a baseball slide in behind low cover: drop onto the left hip, the right leg out ahead, the left
  // hand trailing, the rifle up in the right; come up into a crouch, aiming
  slideCover: () => {
    const seat = (z) => PK(J({ ...ONE_HAND, rG: 1, hips: [0, 0.08, 0], thighR: [-1.35, 0, -0.1], shinR: [0.2, 0, 0], footR: [-0.2, 0, 0], thighL: [-1.0, 0, 0.18], shinL: [1.25, 0, 0], footL: [-0.3, 0, 0],
      spine: [-0.38, 0, 0.04], chest: [-0.05, 0.1, 0], head: [0.42, -0.08, 0], lPole: [1, -0.4, -0.6] }), {});
    const end = CLIPS.crouchAim[1](0, 0);
    return [
      [0, runAt(0), { hp: [0, HY - 0.05, 0] }],
      [0.22, PK(legs(J({ ...ONE_HAND, spine: [-0.1, 0, 0] }), -1.2, 0.4, -0.3, 1.6, -0.05, 0.1), {}), { hp: [0, HY - 0.4, 0.75], lp: [0.36, 0.35, 0.45], lw: 0.6, rf: [-0.12, 0.12, 1.25], rfw: 0.6, lf: [0.12, 0.1, 0.8], lfw: 0.6 }],
      [0.4, seat(1.3), { hp: [0, HY - 0.72, 1.3], lp: [0.34, 0.22, 0.92], rf: [-0.12, 0.07, 1.86], lf: [0.2, 0.07, 1.52], lk: [1, 0.4, 0.2] }],
      [0.75, seat(2.3), { hp: [0, HY - 0.72, 2.15], lp: [0.34, 0.22, 1.77], rf: [-0.12, 0.07, 2.7], lf: [0.2, 0.07, 2.37], lk: [1, 0.4, 0.2] }],
      [0.92, PK(crouchLegs(J({ ...ONE_HAND })), { spine: [0.1, 0, 0] }), { hp: [0, HY - 0.45, 2.5], lp: [0.34, 0.22, 2.1], lw: 0, rf: [-0.12, 0.1, 2.72], lf: [0.14, 0.1, 2.45], rfw: 0.5, lfw: 0.5, lk: [0.6, 0.3, 0.6] }],
      [1.1, end, { hp: [end.hipsPos[0], HY + end.hipsPos[1], 2.6 + end.hipsPos[2]] }],
    ];
  },
};

/* ---------- combat rolls (ai/evade.js): sideways log rolls, a shoulder roll, a dive to prone ---------- */
/**
 * A roll's clip, as a parkour clip (pkClip) but on a root that also goes sideways: key poses with
 * the hips (hp) at [x (his left), y, z (forward)] from where the roll starts, and the root path
 * (ai/evade.js rollAt: [side, forward, up]) taken off, so whoever carries the root along that
 * path (the AIs, the rig stage) has the body roll along the ground with it.
 */
function rlClip(kind, build) {
  let keys = null, RS, RF, RU;
  return (t) => {
    if (!keys) {
      const R = rollKeys(kind);
      RS = R.map((k) => [k[0], k[1]]);
      RF = R.map((k) => [k[0], k[2]]);
      RU = R.map((k) => [k[0], k[3]]);
      keys = build().map(([kt, p, o = {}]) => {
        if (o.hp) p.hipsPos = [o.hp[0], o.hp[1] - REST.hips.y, o.hp[2]];
        return [kt, p];
      });
    }
    const p = pose0();
    for (const k in p) {
      if (Array.isArray(p[k])) p[k] = p[k].map((_, i) => mono(keys.map(([kt, kp]) => [kt, kp[k][i]]), t));
      else p[k] = mono(keys.map(([kt, kp]) => [kt, kp[k]]), t);
    }
    const u = t / ROLLS[kind].dur, s = mono(RS, u), f = mono(RF, u), up = mono(RU, u);
    p.hipsPos = [p.hipsPos[0] - s, p.hipsPos[1] - up, p.hipsPos[2] - f];
    return p;
  };
}
// the rifle held in to the chest, muzzle up past the left shoulder, both hands on it (rolling over it)
const HUG = { wRot: [-0.9, 0.1, 0.5], wOff: [0.03, -0.08, -0.12] };
/** A side roll: sg 1 to his left, -1 to his right (ROLLS.rollLeft / rollRight: d 1.9 m in 1.1 s). */
function sideRoll(sg) {
  const D = ROLLS.rollLeft.geo.d;
  const at = (f) => sg * f * D; // the root's side at that fraction (SIDE_K in ai/evade.js)
  const st0 = aimUpper(stance(pose0()), 1);
  // lying along the ground on the front (prone), turned about the body's long axis by a (log roll)
  const log = (a, o = {}) => {
    const p = prone(pose0());
    Object.assign(p, HUG, { cw: 0, hips: [1.45, a, 0], thighR: [-0.02, 0, -0.06], thighL: [-0.02, 0, 0.06], shinR: [0.15, 0, 0], shinL: [0.15, 0, 0], footR: [0.4, 0, 0], footL: [0.4, 0, 0], head: [-0.7, 0, 0] }, o);
    return p;
  };
  const end = aimUpper(crouchLegs(pose0()), 1);
  end.spine[0] = 0.12;
  end.head[0] = -0.1;
  end.hips = [0, -sg * TAU, 0];
  return [
    [0, st0, { hp: [0, HY - 0.02, 0] }],
    // the step out to that side, down low, leaning into it
    [0.18, PK(crouchLegs(J({ ...HUG })), { hips: [0.55, -sg * 0.25, 0], spine: [0.35, 0, 0], thighR: [-1.3, 0, -0.12 - 0.25 * sg], thighL: [-1.3, 0, 0.12 - 0.25 * sg] }), { hp: [at(0.18), HY - 0.5, 0.08] }],
    // down on the front, already turning onto the shoulder
    [0.34, log(-sg * 0.7), { hp: [at(0.37), 0.24, 0.12] }],
    // over the back
    [0.52, log(-sg * Math.PI), { hp: [at(0.6), 0.26, 0.12] }],
    // onto the front again, the far side
    [0.7, log(-sg * (TAU - 0.5)), { hp: [at(0.79), 0.24, 0.12] }],
    // up onto a knee
    [0.86, PK(crouchLegs(J({ ...HUG })), { hips: [0.7, -sg * TAU, 0], spine: [0.45, 0, 0], head: [-0.4, 0, 0] }), { hp: [at(0.92), HY - 0.55, 0.05] }],
    [1.1, end, { hp: [at(1), HY - 0.36, -0.08] }],
  ];
}
const RL_KEYS = {
  rollLeft: () => sideRoll(1),
  rollRight: () => sideRoll(-1),
  // the shoulder roll: a lunge, the leading shoulder down, over the back diagonally, up in a crouch
  rollForward: () => {
    const D = ROLLS.rollForward.geo.d;
    const tuck = (a, o = {}) => PK(J({ ...HUG, hips: [a, 0, 0.15], spine: [0.6, 0, 0], chest: [0.3, 0, 0], head: [0.7, 0, 0], thighR: [-1.9, 0, -0.1], thighL: [-1.9, 0, 0.1], shinR: [2.2, 0, 0], shinL: [2.2, 0, 0], footR: [-0.4, 0, 0], footL: [-0.4, 0, 0] }), o);
    const end = aimUpper(crouchLegs(pose0()), 1);
    end.spine[0] = 0.12;
    end.head[0] = -0.1;
    end.hips = [TAU, 0, 0];
    return [
      [0, aimUpper(stance(pose0()), 1), { hp: [0, HY - 0.02, 0] }],
      [0.2, PK(legs(J({ ...HUG, spine: [0.7, 0, 0], head: [-0.3, 0, 0] }), -1.3, 1.4, 0.4, 0.4, -0.1, 0.05), {}), { hp: [0, HY - 0.38, 0.19 * D] }],
      [0.38, tuck(1.6), { hp: [0, 0.55, 0.4 * D] }],
      [0.55, tuck(3.1), { hp: [0, 0.5, 0.56 * D] }],
      [0.72, tuck(4.7), { hp: [0, 0.45, 0.73 * D] }],
      [0.9, tuck(6.0, { head: [0.2, 0, 0], spine: [0.5, 0, 0] }), { hp: [0, 0.5, 0.875 * D] }],
      [1.2, end, { hp: [0, HY - 0.36, D - 0.08] }],
    ];
  },
  // a dive forward: off the front foot, flat through the air, the rifle out ahead, onto the chest,
  // sliding a little, and down in the prone, aiming
  diveProne: () => {
    const D = ROLLS.diveProne.geo.d;
    const fly = PK(prone(pose0()), { hips: [1.3, 0, 0], thighR: [0.15, 0, -0.1], thighL: [0.3, 0, 0.1], shinR: [0.3, 0, 0], shinL: [0.1, 0, 0], footR: [0.6, 0, 0], footL: [0.6, 0, 0], head: [-0.9, 0, 0] });
    return [
      [0, aimUpper(stance(pose0()), 1), { hp: [0, HY - 0.02, 0] }],
      [0.25, PK(legs(aimUpper(J({ spine: [0.35, 0, 0], hips: [0.55, 0, 0] }), 1), -0.9, 0.9, 0.5, 0.3, -0.05, 0.05), {}), { hp: [0, HY - 0.2, 0.3 * D] }],
      [0.5, fly, { hp: [0, 0.62, 0.65 * D] }],
      [0.75, PK(prone(pose0()), { hips: [1.5, 0, 0], head: [-0.9, 0, 0] }), { hp: [0, 0.2, 0.9 * D] }],
      [1.25, prone(pose0()), { hp: [0, HY - 0.82, D] }],
    ];
  },
  // what stands in for a roll with a weapon that rules rolling out (ai/weapons.js): down into a
  // crouch, two quick shuffles to that side, the weapon kept up on the threat
  // a forward roll over something on the ground, the right hand taking it up on the way (the end: in his hands)
  rollPickup: () => RL_KEYS.rollForward().map(([t, p, o], i, a) => [t, i === a.length - 1 ? p : Object.assign({}, p, { rG: 0, rH: 0, rT: i === 2 || i === 3 ? [-0.2, 1.05, 0.55] : [-0.25, 0.97, 0.07], rPole: [-0.4, -0.2, -1] }), o]),
  sidestepLeft: () => sideStep(1),
  sidestepRight: () => sideStep(-1),
};
/** The crouched side step: sg 1 to his left, -1 to his right (ROLLS.sidestepLeft / Right). */
function sideStep(sg) {
  const kind = sg > 0 ? 'sidestepLeft' : 'sidestepRight', dur = ROLLS[kind].dur;
  const at = (t) => rollAt(kind, t / dur)[0]; // the hips over the root all along
  const low = (spread, drop, lean) => {
    const p = aimUpper(crouchLegs(pose0()), 1);
    p.spine[0] = 0.18; p.head[0] = -0.12;
    p.hips[2] = -sg * lean;
    // the leading leg (the left going left) out to the side, the other drawn in after it
    const lead = sg > 0 ? 'L' : 'R', trail = sg > 0 ? 'R' : 'L';
    p['thigh' + lead][2] += sg * spread;
    p['thigh' + trail][2] += sg * 0.04;
    p['foot' + lead][0] -= 0.1 * spread;
    return [p, drop];
  };
  const K = [[0.0, aimUpper(stance(pose0()), 1), 0.02], [0.14, ...low(0.05, 0.4, 0.04)], [0.3, ...low(0.42, 0.44, 0.1)], [0.42, ...low(0.02, 0.45, 0.05)], [0.58, ...low(0.42, 0.44, 0.1)], [0.68, ...low(0.02, 0.42, 0.04)], [0.8, ...low(0, 0.36, 0)]];
  return K.map(([t, p, drop]) => [t, p, { hp: [at(t), HY - drop, t === 0 ? 0 : -0.08] }]);
}

/* ---------- hand-to-hand (ai/melee.js): the boxing guard, strikes, kicks, defence, judo throws ---------- */
/**
 * No weapon in his hands (the rifle on his back, if he has one): fists up in a boxing guard, light
 * on his feet. Each strike is the guard with the striking limb thrown out and back (lands at
 * MELEE[k].hit); the throws and the clinch are pairs: the thrower's clip and the thrown man's
 * (`<move>_d`), both made for the two facing each other PAIR_D apart; the thrown man's ends on his
 * back where he lands (MELEE[k].land along his facing), as 'downed' then lies, and 'getUp' gets
 * him up again.
 */
/** The guard (f: the bounce on his feet): left foot and fist forward, the right fist by the chin, elbows in. */
function boxGuard(p, f = 0) {
  const b = sin(2 * f);
  p.hipsPos = [0, -0.1 + 0.015 * b, 0.02];
  p.thighL = [-0.6, 0, 0.1]; p.shinL = [0.85, 0, 0]; p.footL = [-0.25, 0, 0];
  p.thighR = [0.3, 0, -0.12]; p.shinR = [0.35, 0, 0]; p.footR = [-0.65, 0, 0];
  p.spine = [0.12, -0.22, 0]; p.chest = [0.05, -0.08, 0]; p.neck = [-0.05, 0.1, 0]; p.head = [-0.12, 0.2, 0];
  fistsFree(p);
  p.lT = [0.1, 1.5 + 0.01 * sin(f + 1), 0.32]; p.rT = [-0.1, 1.52 + 0.01 * b, 0.21];
  p.lPole = [1, -0.9, -0.2]; p.rPole = [-1, -0.9, -0.2];
  return p;
}
/** Hands off any weapon, the rifle on his back (when he has one). */
function fistsFree(p) {
  p.rG = p.lG = p.rH = p.lH = 0;
  p.sling = 0; p.sling2 = 1; p.cw = 0; p.aim = 0; p.kW = 0; p.mag = 0; p.lMag = 0;
  return p;
}
const G = () => boxGuard(pose0());
/** A strike: the guard, with what fn(p, e, t) does at e (0..1: thrown out, held, back) over env(t, a, b, c, d). */
const strike = (a, b, c, d, fn) => (t) => {
  const p = G();
  fn(p, env(t, a, b, c, d), t);
  return p;
};
/** Lying on his back (head back the way he came), hands by his sides: thrown, knocked down. */
function lying(p, f = 0, z = 0) {
  downPose(p, f);
  fistsFree(p);
  p.lW = p.rW = 0; p.lT = [0.3, 1.0, 0.0]; p.rT = [-0.3, 1.0, 0.0];
  p.hipsPos = [0, -0.8, z];
  return p;
}
/** Holding the other man in a clinch: a hand behind his neck, the other on his arm, heads together. */
function clinchPose(p, f = 0) {
  boxGuard(p, f);
  p.spine = [0.3, 0.05 * sin(f), 0]; p.chest = [0.1, 0, 0]; p.head = [-0.25, 0, 0];
  p.lT = [0.12, 1.42 + 0.01 * sin(f), 0.42]; p.rT = [-0.1, 1.3, 0.4];
  p.lPole = [1, -0.4, -0.3]; p.rPole = [-1, -0.7, -0.2];
  return p;
}
const T2 = Math.PI * 2;
/** The thrower's keys: in close, turned in under him (hips about), the lift, the throw, standing over him. */
function throwKeys(dur, low, hit) {
  const k = (o) => Object.assign(clinchPose(pose0()), o);
  return [
    [0, clinchPose(pose0())],
    [hit * 0.45, k({ hips: [0, Math.PI, 0], hipsPos: [0, -0.15 - low, 0.32], spine: [0.25, 0, 0], thighL: [-0.5, 0, 0.15], thighR: [-0.5, 0, -0.15], shinL: [0.9, 0, 0], shinR: [0.9, 0, 0], footL: [-0.4, 0, 0], footR: [-0.4, 0, 0], lT: [0.15, 1.2, 0.35], rT: [-0.15, 1.25, 0.3] })],
    [hit, k({ hips: [0, Math.PI, 0], hipsPos: [0, -0.1 - low, 0.32], spine: [0.9, 0, 0], head: [-0.4, 0, 0], thighL: [-0.4, 0, 0.15], thighR: [-0.4, 0, -0.15], shinL: [0.7, 0, 0], shinR: [0.7, 0, 0], footL: [-0.3, 0, 0], footR: [-0.3, 0, 0], lT: [0.2, 1.1, 0.45], rT: [-0.15, 1.05, 0.4] })],
    [dur, k({ hips: [0, Math.PI, 0], hipsPos: [0, -0.12, 0.32], spine: [0.45, 0, 0], head: [-0.3, 0, 0], thighL: [-0.3, 0, 0.12], thighR: [-0.2, 0, -0.12], shinL: [0.5, 0, 0], shinR: [0.4, 0, 0], footL: [-0.2, 0, 0], footR: [-0.2, 0, 0], lT: [0.2, 1.0, 0.45], rT: [-0.2, 1.0, 0.45] })],
  ];
}
/** The thrown man's keys: pulled onto the thrower's hip, over it (head first), onto his back `land` m on. */
function thrownKeys(dur, arc, hit, land) {
  const k = (o) => Object.assign(clinchPose(pose0()), o);
  const end = lying(pose0(), 0, land);
  end.hips[0] += T2; // (over forwards: a turn and a half, landing face up)
  return [
    [0, clinchPose(pose0())],
    [hit * 0.45, k({ spine: [0.45, 0, 0], hipsPos: [0, -0.05, 0.15], head: [-0.4, 0, 0] })],
    [hit * 0.82, k({ hips: [1.45, 0, 0], hipsPos: [0, 0.15 + arc, 0.55], spine: [0.1, 0, 0], thighL: [0.1, 0, 0.1], thighR: [0.1, 0, -0.1], shinL: [0.3, 0, 0], shinR: [0.2, 0, 0], footL: [0.3, 0, 0], footR: [0.3, 0, 0] })],
    [hit, k({ hips: [Math.PI, 0, 0], hipsPos: [0, 0.25 + arc, 0.5 + 0.45 * land], spine: [0.15, 0, 0], thighL: [-0.4, 0, 0.1], thighR: [-0.3, 0, -0.1], shinL: [0.5, 0, 0], shinR: [0.4, 0, 0] })],
    [hit + (dur - hit) * 0.45, end],
    [dur, lying(Object.assign(pose0(), {}), 0.5, land)],
  ].map(([t, p], i, a) => (i === a.length - 1 ? [t, Object.assign(p, { hips: [p.hips[0] + T2, p.hips[1], p.hips[2]] })] : [t, p]));
}
/** The foot sweep's thrown man: his leading foot swept out from under him, he goes over backwards. */
function sweptKeys(dur, hit, land) {
  const k = (o) => Object.assign(clinchPose(pose0()), o);
  return [
    [0, clinchPose(pose0())],
    [hit, k({ thighR: [-0.9, 0, -0.2], shinR: [0.1, 0, 0], hips: [-0.3, 0, 0], hipsPos: [0, -0.05, 0], spine: [-0.1, 0, 0], head: [0.3, 0, 0] })],
    [hit + 0.25, k({ thighR: [-1.2, 0, -0.2], thighL: [-0.6, 0, 0.1], shinL: [0.6, 0, 0], hips: [-1.0, 0, 0], hipsPos: [0, -0.45, land * 0.6], head: [0.6, 0, 0] })],
    [dur, lying(pose0(), 0, land)],
  ];
}
function sweepKeys(dur, hit) {
  const k = (o) => Object.assign(clinchPose(pose0()), o);
  return [
    [0, clinchPose(pose0())],
    [hit * 0.6, k({ thighL: [-0.3, 0, -0.1], shinL: [0.3, 0, 0], footL: [0.3, 0, 0], hipsPos: [0, -0.06, 0.05] })],
    [hit, k({ thighL: [-0.55, 0, -0.45], shinL: [0.1, 0, 0], footL: [0.5, 0, 0], chest: [0.1, 0.4, 0], lT: [0.12, 1.2, 0.45], rT: [-0.05, 1.15, 0.42], hipsPos: [0, -0.08, 0.05] })],
    [dur, G()],
  ];
}
const KNOCK_K = (() => {
  const back = -0.55;
  return [
    [0, G()],
    [0.2, Object.assign(G(), { head: [0.5, 0.2, 0], chest: [-0.25, 0, 0], hipsPos: [0, -0.15, -0.08] })],
    [0.55, Object.assign(G(), { hips: [-0.9, 0, 0], hipsPos: [0, -0.62, -0.3], thighL: [-0.9, 0, 0.1], thighR: [-0.9, 0, -0.1], shinL: [1.2, 0, 0], shinR: [1.2, 0, 0], head: [0.3, 0, 0], lT: [0.3, 0.9, -0.1], rT: [-0.3, 0.9, -0.1] })],
    [1.0, lying(pose0(), 0, back)],
  ];
})();
const GETUP_K = [
  [0, lying(pose0())],
  [0.35, Object.assign(lying(pose0()), { hips: [-0.7, 0, 0], hipsPos: [0, -0.68, 0], spine: [0.5, 0, 0], head: [0, 0, 0], thighR: [-1.2, 0, -0.1], shinR: [2.0, 0, 0], lT: [0.3, 0.9, -0.15] })],
  [0.8, (() => {
    const p = droneKneel(pose0(), 1);
    fistsFree(p);
    p.lT = [0.12, 1.25, 0.3]; p.rT = [-0.12, 1.25, 0.25];
    return p;
  })()],
  [1.3, G()],
];
/* ---------- close combat beyond the blow (ai/closeCombat.js, PLAN3 ES): disarms, kicks, takedowns, the ground, counters ---------- */
/** The guard with these set (a key of the close clips). */
const gk = (o) => Object.assign(G(), o);
/** Kneeling over a man on the ground, the hands on him (f: the shift of his weight). */
function kneelOver(p, f = 0, reach = 0.55) {
  fistsFree(p);
  p.hipsPos = [0, -0.55, 0.05]; p.hips = [0.15, 0, 0];
  p.thighL = [-1.5, 0, 0.18]; p.shinL = [1.55, 0, 0]; p.footL = [0.1, 0, 0];
  p.thighR = [0.05, 0, -0.2]; p.shinR = [1.55, 0, 0]; p.footR = [-0.2, 0, 0];
  p.spine = [0.55 + 0.04 * sin(f), 0, 0]; p.chest = [0.15, 0, 0]; p.head = [-0.35, 0, 0];
  p.lT = [0.18, 0.55 + 0.02 * sin(f), reach]; p.rT = [-0.18, 0.55 - 0.02 * sin(f), reach];
  p.lPole = [1, -0.2, -0.5]; p.rPole = [-1, -0.2, -0.5];
  return p;
}
/** Lying on his back, or face down (front: rolled over about his spine), the arms working. */
function lyingHeld(p, f = 0, front = false) {
  lying(p, f);
  p.hips = [p.hips[0], front ? Math.PI : 0, p.hips[2]];
  p.lT = [0.32, 1.05 + 0.05 * sin(f * 2), 0.1]; p.rT = [front ? -0.15 : -0.3, front ? 1.1 : 1.05 - 0.05 * sin(f * 2), front ? -0.2 : 0.1];
  return p;
}
const CLOSE_CLIPS = {
  // disarms
  wristLock: [CLOSE.wristLock.dur, (t) => keyed([
    [0, G()],
    [0.35, gk({ lT: [0.06, 1.25, 0.56], rT: [-0.1, 1.22, 0.5], spine: [0.25, -0.1, 0], hipsPos: [0, -0.12, 0.06] })],
    [CLOSE.wristLock.hit, gk({ lT: [0.22, 1.0, 0.42], rT: [-0.02, 0.98, 0.5], spine: [0.4, 0.45, 0], chest: [0.1, 0.2, 0], hipsPos: [0, -0.18, 0.04] })],
    [1.1, gk({ lT: [0.12, 1.4, 0.3], rT: [-0.16, 1.18, 0.28], spine: [0.1, 0.1, 0] })],
    [CLOSE.wristLock.dur, G()],
  ], t)],
  wristLock_d: [CLOSE.wristLock.dur, (t) => keyed([
    [0, gk({ rT: [-0.08, 1.3, 0.52] })],
    [0.35, gk({ rT: [-0.06, 1.26, 0.55] })],
    [CLOSE.wristLock.hit, gk({ rT: [0.02, 1.0, 0.58], spine: [0.85, 0, -0.25], head: [-0.5, 0, 0], hipsPos: [0, -0.32, 0.1], thighL: [-0.9, 0, 0.1], shinL: [1.2, 0, 0] })],
    [1.1, gk({ spine: [0.45, 0, 0], hipsPos: [0, -0.2, -0.1], rT: [-0.12, 1.1, 0.3] })],
    [CLOSE.wristLock.dur, G()],
  ], t)],
  forearmStrike: [CLOSE.forearmStrike.dur, (t) => keyed([
    [0, G()],
    [0.14, gk({ lT: [0.2, 1.62, 0.3], spine: [0, 0.3, 0] })],
    [CLOSE.forearmStrike.hit, gk({ lT: [-0.02, 1.05, 0.6], spine: [0.25, -0.35, 0], hipsPos: [0, -0.12, 0.06] })],
    [CLOSE.forearmStrike.dur, G()],
  ], t)],
  kickDisarm: [CLOSE.kickDisarm.dur, (t) => {
    const p = G(), c = env(t, 0.05, 0.22, 0.45, 0.7), x = env(t, 0.22, CLOSE.kickDisarm.hit, CLOSE.kickDisarm.hit + 0.05, 0.55);
    p.thighR = [0.3 - 2.1 * c, 0, -0.1 - 0.2 * c]; p.shinR = [0.35 + 1.5 * c - 1.7 * x, 0, 0]; p.footR = [-0.65 + 1.1 * c, 0, 0];
    p.thighL = [-0.2, 0, 0.08]; p.shinL = [0.3, 0, 0]; p.spine[0] -= 0.35 * c; p.hipsPos[2] -= 0.06 * c;
    return p;
  }],
  holsterStrip: [CLOSE.holsterStrip.dur, (t) => keyed([
    [0, G()],
    [CLOSE.holsterStrip.hit, gk({ rT: [-0.32, 0.95, 0.5], lT: [0.08, 1.3, 0.5], spine: [0.35, -0.3, 0], hipsPos: [0, -0.15, 0.08] })],
    [0.75, gk({ rT: [-0.15, 1.2, 0.3], spine: [0.1, 0, 0] })],
    [CLOSE.holsterStrip.dur, G()],
  ], t)],
  holsterStrip_d: [CLOSE.holsterStrip.dur, (t) => keyed([
    [0, G()],
    [CLOSE.holsterStrip.hit, gk({ rT: [-0.3, 1.0, 0.1], spine: [0.1, 0.35, 0], hipsPos: [0, -0.1, -0.05] })],
    [CLOSE.holsterStrip.dur, G()],
  ], t)],
  // kicks
  pushKick: [CLOSE.pushKick.dur, (t) => {
    const p = G(), c = env(t, 0.03, 0.18, 0.38, 0.6), x = env(t, 0.18, CLOSE.pushKick.hit, CLOSE.pushKick.hit + 0.08, 0.5);
    p.thighR = [0.3 - 1.7 * c, 0, -0.05]; p.shinR = [0.35 + 1.5 * c - 1.85 * x, 0, 0]; p.footR = [-0.65 + 0.5 * c - 0.5 * x, 0, 0];
    p.thighL = [-0.1, 0, 0.08]; p.shinL = [0.25, 0, 0]; p.spine[0] -= 0.4 * c; p.hipsPos[2] += 0.08 * x;
    return p;
  }],
  stomp: [CLOSE.stomp.dur, (t) => keyed([
    [0, G()],
    [0.25, gk({ thighR: [-1.4, 0, -0.08], shinR: [1.7, 0, 0], footR: [0.1, 0, 0], thighL: [-0.15, 0, 0.08], shinL: [0.3, 0, 0], spine: [0.15, 0, 0], lT: [0.15, 1.35, 0.3] })],
    [CLOSE.stomp.hit, gk({ thighR: [-0.75, 0, -0.08], shinR: [0.45, 0, 0], footR: [0.15, 0, 0], hipsPos: [0, -0.16, 0.08], spine: [0.3, 0, 0], head: [-0.3, 0, 0] })],
    [CLOSE.stomp.dur, G()],
  ], t)],
  kickAway: [CLOSE.kickAway.dur, (t) => keyed([
    [0, G()],
    [0.15, gk({ thighR: [0.45, 0, -0.1], shinR: [0.5, 0, 0], head: [-0.35, 0, 0] })],
    [CLOSE.kickAway.hit, gk({ thighR: [-0.75, 0, -0.35], shinR: [0.15, 0, 0], footR: [0.2, 0, 0], head: [-0.35, 0, 0], spine: [-0.1, -0.2, 0] })],
    [CLOSE.kickAway.dur, G()],
  ], t)],
  // takedowns (the man taken down goes as a body in the world: sim/closeCombat.js; his clip for the Rig)
  tackle: [CLOSE.tackle.dur, (t) => keyed([
    [0, G()],
    [0.25, gk({ hipsPos: [0, -0.35, 0.2], spine: [0.9, 0, 0], head: [-0.6, 0, 0], thighL: [-1.0, 0, 0.1], shinL: [1.0, 0, 0], thighR: [0.5, 0, -0.1], shinR: [0.6, 0, 0], lT: [0.25, 0.95, 0.6], rT: [-0.25, 0.95, 0.6] })],
    [CLOSE.tackle.hit, gk({ hipsPos: [0, -0.5, 0.55], hips: [0.5, 0, 0], spine: [0.8, 0, 0], head: [-0.7, 0, 0], thighL: [-0.4, 0, 0.1], shinL: [0.6, 0, 0], thighR: [0.6, 0, -0.1], shinR: [0.2, 0, 0], lT: [0.25, 0.75, 0.75], rT: [-0.25, 0.75, 0.75] })],
    [0.85, kneelOver(pose0(), 0, 0.65)],
    [CLOSE.tackle.dur, kneelOver(pose0(), 0.5, 0.6)],
  ], t)],
  tackle_d: [CLOSE.tackle.dur, (t) => keyed([
    [0, G()],
    [CLOSE.tackle.hit, gk({ hips: [-0.6, 0, 0], hipsPos: [0, -0.2, -0.2], spine: [-0.2, 0, 0], head: [0.4, 0, 0], lT: [0.3, 1.5, 0.1], rT: [-0.3, 1.5, 0.1] })],
    [0.9, lying(pose0(), 0, -0.9)],
    [CLOSE.tackle.dur, lying(pose0(), 0.4, -0.9)],
  ], t)],
  doubleLeg: [CLOSE.doubleLeg.dur, (t) => keyed([
    [0, G()],
    [0.35, gk({ hipsPos: [0, -0.45, 0.25], spine: [0.75, 0, 0], head: [-0.4, 0, 0], thighL: [-1.2, 0, 0.12], shinL: [1.3, 0, 0], thighR: [0.4, 0, -0.1], shinR: [1.2, 0, 0], lT: [0.25, 0.75, 0.55], rT: [-0.25, 0.75, 0.55] })],
    [CLOSE.doubleLeg.hit, gk({ hipsPos: [0, -0.3, 0.45], spine: [0.6, 0, 0], head: [-0.2, 0, 0], thighL: [-0.6, 0, 0.12], shinL: [0.8, 0, 0], thighR: [0.2, 0, -0.1], shinR: [0.5, 0, 0], lT: [0.2, 0.7, 0.45], rT: [-0.2, 0.7, 0.45] })],
    [1.0, kneelOver(pose0(), 0, 0.6)],
    [CLOSE.doubleLeg.dur, kneelOver(pose0(), 0.5, 0.55)],
  ], t)],
  doubleLeg_d: [CLOSE.doubleLeg.dur, (t) => keyed([
    [0, G()],
    [CLOSE.doubleLeg.hit, gk({ hips: [-0.5, 0, 0], hipsPos: [0, -0.15, -0.15], thighL: [-0.2, 0, 0.05], thighR: [-0.2, 0, -0.05], shinL: [0.1, 0, 0], shinR: [0.1, 0, 0], lT: [0.25, 1.3, 0.35], rT: [-0.25, 1.3, 0.35] })],
    [1.0, lying(pose0(), 0, -0.6)],
    [CLOSE.doubleLeg.dur, lying(pose0(), 0.4, -0.6)],
  ], t)],
  // the ground
  pin: [CLOSE.pin.dur, (t) => keyed([[0, G()], [0.45, kneelOver(pose0(), 0, 0.5)], [CLOSE.pin.dur, kneelOver(pose0(), 0.4, 0.55)]], t)],
  pinHold: [2.0, (t, u) => kneelOver(pose0(), TAU * u, 0.55)],
  pin_d: [CLOSE.pin.dur, (t) => keyed([[0, lying(pose0())], [CLOSE.pin.dur, lyingHeld(pose0(), 0)]], t)],
  pinned: [2.0, (t, u) => lyingHeld(pose0(), TAU * u)],
  turnOver: [CLOSE.turnOver.dur, (t) => keyed([
    [0, kneelOver(pose0(), 0, 0.55)],
    [0.4, Object.assign(kneelOver(pose0(), 0, 0.7), { lT: [0.35, 0.45, 0.7], rT: [-0.05, 0.5, 0.7] })],
    [CLOSE.turnOver.hit, Object.assign(kneelOver(pose0(), 0, 0.5), { lT: [0.0, 0.7, 0.45], rT: [-0.3, 0.6, 0.4], spine: [0.4, -0.4, 0] })],
    [CLOSE.turnOver.dur, Object.assign(kneelOver(pose0(), 0.3, 0.5), { rT: [-0.1, 0.75, 0.35] })],
  ], t)],
  turnOver_d: [CLOSE.turnOver.dur, (t) => keyed([
    [0, lyingHeld(pose0(), 0)],
    [CLOSE.turnOver.hit, Object.assign(lyingHeld(pose0(), 0), { hips: [-1.5, Math.PI / 2, 0] })],
    [CLOSE.turnOver.dur, lyingHeld(pose0(), 0, true)],
  ], t)],
  pinnedFront: [2.0, (t, u) => lyingHeld(pose0(), TAU * u, true)],
  // counters
  sprawl: [CLOSE.sprawl.dur, (t) => keyed([
    [0, G()],
    [0.25, gk({ hipsPos: [0, -0.62, -0.35], hips: [1.0, 0, 0], thighL: [0.55, 0, 0.25], thighR: [0.55, 0, -0.25], shinL: [0.15, 0, 0], shinR: [0.15, 0, 0], spine: [0.2, 0, 0], head: [-0.6, 0, 0], lT: [0.25, 0.55, 0.45], rT: [-0.25, 0.55, 0.45] })],
    [0.55, gk({ hipsPos: [0, -0.55, -0.3], hips: [0.9, 0, 0], thighL: [0.5, 0, 0.25], thighR: [0.5, 0, -0.25], shinL: [0.2, 0, 0], shinR: [0.2, 0, 0], spine: [0.2, 0, 0], head: [-0.6, 0, 0], lT: [0.25, 0.6, 0.45], rT: [-0.25, 0.6, 0.45] })],
    [CLOSE.sprawl.dur, G()],
  ], t)],
  hipBlock: [CLOSE.hipBlock.dur, (t) => keyed([
    [0, clinchPose(pose0())],
    [0.2, gk({ hipsPos: [0, -0.28, -0.15], spine: [0.3, 0, 0], thighL: [-0.85, 0, 0.2], thighR: [-0.3, 0, -0.2], shinL: [1.0, 0, 0], shinR: [0.8, 0, 0], lT: [0.15, 1.02, 0.42], rT: [-0.15, 1.02, 0.42] })],
    [0.5, gk({ hipsPos: [0, -0.25, -0.12], spine: [0.25, 0, 0], thighL: [-0.8, 0, 0.2], thighR: [-0.3, 0, -0.2], shinL: [0.95, 0, 0], shinR: [0.8, 0, 0], lT: [0.15, 1.05, 0.48], rT: [-0.15, 1.05, 0.48] })],
    [CLOSE.hipBlock.dur, G()],
  ], t)],
  catchKick: [CLOSE.catchKick.dur, (t) => keyed([
    [0, G()],
    [0.2, gk({ lT: [0.12, 1.0, 0.38], rT: [-0.05, 1.15, 0.4], spine: [0.15, -0.2, 0], hipsPos: [0, -0.12, 0] })],
    [0.5, gk({ lT: [0.25, 1.05, 0.3], rT: [-0.05, 1.2, 0.45], spine: [0.1, 0.4, 0], thighR: [-0.4, 0, -0.5], shinR: [0.2, 0, 0], hipsPos: [0, -0.12, 0] })],
    [CLOSE.catchKick.dur, G()],
  ], t)],
  wristEscape: [CLOSE.wristEscape.dur, (t) => keyed([
    [0, gk({ rT: [-0.08, 1.3, 0.5] })],
    [0.2, gk({ rT: [-0.2, 1.3, 0.12], lT: [0.1, 1.35, 0.45], spine: [0, 0.45, 0], hipsPos: [0, -0.06, -0.08] })],
    [CLOSE.wristEscape.dur, G()],
  ], t)],
  escape: [CLOSE.escape.dur, (t) => keyed([
    [0, lyingHeld(pose0(), 0)],
    [0.35, Object.assign(lyingHeld(pose0(), 1), { hipsPos: [0, -0.62, 0], thighL: [-1.0, 0, 0.2], shinL: [1.6, 0, 0], thighR: [-1.0, 0, -0.2], shinR: [1.6, 0, 0] })],
    [0.7, Object.assign(lying(pose0()), { hips: [-1.5, 1.2, 0], hipsPos: [0, -0.75, -0.3] })],
    [CLOSE.escape.dur, lying(pose0(), 0, -0.4)],
  ], t)],
  // the man's side
  disarmed: [CLOSE_REACT.disarmed.dur, strike(0, 0.08, 0.2, CLOSE_REACT.disarmed.dur, (p, e) => {
    p.rT = lerpA(p.rT, [-0.25, 1.15, 0.2], e); p.spine[1] -= 0.3 * e; p.hipsPos[2] -= 0.05 * e; p.head[0] += 0.15 * e;
  })],
  pushed: [CLOSE_REACT.pushed.dur, (t) => keyed([
    [0, G()],
    [0.15, gk({ spine: [0.55, 0, 0], head: [0.2, 0, 0], hipsPos: [0, -0.15, -0.1], lT: [0.12, 1.15, 0.3], rT: [-0.12, 1.15, 0.3], thighL: [0.35, 0, 0.1], shinL: [0.4, 0, 0] })],
    [0.4, gk({ spine: [0.2, 0, 0], thighR: [0.5, 0, -0.1], shinR: [0.4, 0, 0], hipsPos: [0, -0.12, -0.05] })],
    [CLOSE_REACT.pushed.dur, G()],
  ], t)],
};
/* ---------- the martial arts (ai/martialArts.js, PLAN3 FB): tricking, capoeira, kung fu ---------- */
/** 0 before a, 1 after b, smooth between. */
const ramp = (t, a, b) => sm01(Math.max(0, Math.min(1, (t - a) / (b - a))));
/** A jump: off the floor at a, back on it at b, h m up at the top. */
const hop = (t, a, b, h) => (t <= a || t >= b ? 0 : 4 * h * ((t - a) / (b - a)) * (1 - (t - a) / (b - a)));
/** The hands on the floor in front of him (figure space), by e. */
const handsDown = (p, e, l = [0.2, 0.06, 0.4], r = [-0.14, 0.06, 0.36]) => {
  p.lTW = l; p.rTW = r; p.lW = e; p.rW = e;
  return p;
};
/** A spinning kick in the air: the turn (turns of 2π by t1), the jump, the left knee driven up, the right leg whipped round at head height. */
const airKick = (K, o) => (t) => {
  const p = G(), s = ramp(t, 0.05, K.hit - 0.02), c = env(t, K.hit - 0.18, K.hit - 0.02, K.hit + 0.04, K.hit + 0.28), x = env(t, K.hit - 0.12, K.hit, K.hit + 0.05, K.hit + 0.2);
  const up = hop(t, K.air[0], K.air[1], o.h), dip = env(t, 0.08, K.air[0] - 0.04, K.air[0] - 0.02, K.air[0] + 0.04), l = env(t, K.air[0] - 0.1, K.air[0] + 0.04, K.hit - 0.12, K.hit + 0.08);
  p.hips = [-(o.back ?? 0) * c, T2 * s + 0.6 * c, (o.roll ?? 0.15) * c];
  p.hipsPos = [0, -0.1 + up - 0.14 * dip, 0.02 + 0.12 * c];
  p.thighL = [-0.6 - 0.9 * l, 0, 0.1]; p.shinL = [0.85 + 0.8 * l, 0, 0];
  p.thighR = [0.3 - 2.05 * c, 0, -0.12 - 0.5 * c]; p.shinR = [0.35 + 1.5 * c - 1.75 * x, 0, 0]; p.footR = [-0.65 + 0.9 * c, 0, 0];
  p.spine[1] -= 0.5 * c; p.spine[0] -= 0.2 * c;
  p.lT = lerpA(p.lT, [0.38, 1.36, 0.08], c); p.rT = lerpA(p.rT, [-0.42, 1.3, -0.05], c);
  // (the 540: the legs change in the air, down on the leg that kicked)
  if (o.swap) {
    const w = env(t, K.hit + 0.04, K.hit + 0.16, K.air[1] - 0.02, K.air[1] + 0.12);
    p.thighL = lerpA(p.thighL, [0.75, 0, 0.25], w); p.shinL = lerpA(p.shinL, [1.1, 0, 0], w);
  }
  return p;
};
const MARTIAL_CLIPS = {
  // tricking
  tornadoKick: [CLOSE.tornadoKick.dur, airKick(CLOSE.tornadoKick, { h: 0.36 })],
  kick540: [CLOSE.kick540.dur, airKick(CLOSE.kick540, { h: 0.55, back: 0.35, roll: 0.4, swap: true })],
  butterflyKick: [CLOSE.butterflyKick.dur, (t) => {
    // the body laid out flat, turning; the legs thrown up behind it one after the other
    const p = G(), s = ramp(t, 0.1, 0.82), a = env(t, 0.2, 0.38, 0.62, 0.82), up = hop(t, 0.28, 0.7, 0.3);
    const l = env(t, 0.24, 0.4, 0.46, 0.66), r = env(t, 0.36, 0.5, 0.58, 0.78);
    p.hips = [1.25 * a, T2 * s, 0]; p.hipsPos = [0, -0.1 + up - 0.1 * env(t, 0.1, 0.24, 0.26, 0.32), 0.02];
    p.spine = [0.12 - 0.3 * a, -0.22 * (1 - a), 0]; p.head = [-0.12 - 0.5 * a, 0.2 * (1 - a), 0];
    p.thighL = [-0.6 * (1 - l) + 0.75 * l - 1.0 * a * (1 - l), 0, 0.1 + 0.45 * l]; p.shinL = [0.85 * (1 - l) + 0.15 * l, 0, 0];
    p.thighR = [0.3 * (1 - r) + 0.8 * r - 1.0 * a * (1 - r), 0, -0.12 - 0.45 * r]; p.shinR = [0.35 * (1 - r) + 0.15 * r, 0, 0];
    p.lT = lerpA(p.lT, [0.62, 1.38, 0.12], a); p.rT = lerpA(p.rT, [-0.62, 1.38, 0.12], a);
    return p;
  }],
  hook360: [CLOSE.hook360.dur, (t) => {
    // turning the other way, a short jump, the right heel brought round and hooked through
    const p = G(), s = ramp(t, 0.08, 0.64), c = env(t, 0.3, 0.46, 0.54, 0.76), hk = env(t, 0.5, 0.57, 0.62, 0.76), up = hop(t, 0.32, 0.56, 0.24);
    p.hips = [0, -T2 * s, -0.2 * c]; p.hipsPos = [0, -0.1 + up, 0.02];
    p.thighR = [0.3 - 0.95 * c, 0, -0.12 - 1.3 * c]; p.shinR = [0.35 - 0.25 * c + 1.2 * hk, 0, 0]; p.footR = [-0.65 + 0.7 * c, 0, 0];
    p.thighL = [-0.6 - 0.3 * c, 0, 0.1]; p.shinL = [0.85 + 0.3 * c, 0, 0];
    p.spine[2] = 0.3 * c; p.lT = lerpA(p.lT, [0.4, 1.4, 0.1], c);
    return p;
  }],
  // capoeira
  ginga: [CLOSE.ginga.dur, (t, u) => {
    // never still: side to side, the foot of the side he leaves stepped back, the arm of that side across his face
    const p = G(), s = sin(TAU * u), a = Math.max(0, s), b = Math.max(0, -s);
    p.hipsPos = [0.2 * s, -0.24 - 0.06 * Math.abs(s), -0.04];
    p.thighL = [-0.75 + 1.15 * a, 0, 0.18]; p.shinL = [1.0 - 0.3 * a, 0, 0]; p.footL = [-0.25 - 0.4 * a, 0, 0];
    p.thighR = [-0.75 + 1.15 * b, 0, -0.18]; p.shinR = [1.0 - 0.3 * b, 0, 0]; p.footR = [-0.25 - 0.4 * b, 0, 0];
    p.spine = [0.32, 0.3 * s, 0]; p.chest = [0.05, 0.15 * s, 0]; p.head = [-0.25, -0.3 * s, 0];
    p.lT = [0.12 - 0.2 * a + 0.2 * b, 1.42 - 0.35 * b, 0.36 - 0.25 * b]; p.rT = [-0.12 + 0.2 * b - 0.2 * a, 1.42 - 0.35 * a, 0.36 - 0.25 * a];
    return p;
  }],
  au: [CLOSE.au.dur, (t) => {
    // the cartwheel: over sideways on the hands, the legs wide
    const p = G(), r = ramp(t, 0.08, 0.84), m = env(t, 0.12, 0.34, 0.6, 0.84);
    p.hips = [0, 0, -T2 * r]; p.hipsPos = [0, -0.1 * (1 - m) - 0.06 * m, 0.02];
    p.spine = [0.12 * (1 - m), -0.22 * (1 - m), 0]; p.chest = [0, 0, 0]; p.head = [-0.12 * (1 - m), 0.2 * (1 - m), 0];
    p.thighL = [-0.6 * (1 - m) - 0.1 * m, 0, 0.1 + 0.7 * m]; p.shinL = [0.85 * (1 - m) + 0.1 * m, 0, 0];
    p.thighR = [0.3 * (1 - m) - 0.1 * m, 0, -0.12 - 0.7 * m]; p.shinR = [0.35 * (1 - m) + 0.1 * m, 0, 0];
    p.lT = lerpA(p.lT, [0.34, 2.0, 0.05], m); p.rT = lerpA(p.rT, [-0.34, 2.0, 0.05], m);
    return p;
  }],
  esquiva: [CLOSE.esquiva.dur, (t) => {
    // down and to the side under it, a hand on the floor, the other arm over his face
    const p = G(), e = env(t, 0, 0.15, 0.45, CLOSE.esquiva.dur);
    p.hipsPos = [0.26 * e, -0.1 - 0.46 * e, 0.02]; p.spine = [0.12 + 0.45 * e, -0.22, 0.5 * e]; p.head = [-0.12 - 0.2 * e, 0.2, 0];
    p.thighL = [-0.6 - 0.8 * e, 0, 0.1 + 0.3 * e]; p.shinL = [0.85 + 1.0 * e, 0, 0];
    p.thighR = [0.3 - 0.9 * e, 0, -0.12 - 0.5 * e]; p.shinR = [0.35 + 0.9 * e, 0, 0];
    p.lTW = [0.62, 0.06, 0.1]; p.lW = e; p.rT = lerpA(p.rT, [-0.02, 1.56, 0.3], e);
    return p;
  }],
  martelo: [CLOSE.martelo.dur, (t) => {
    const p = G(), c = env(t, 0.03, 0.2, 0.32, 0.5), x = env(t, 0.14, CLOSE.martelo.hit, CLOSE.martelo.hit + 0.05, 0.44);
    p.hips = [0, 1.1 * c, 0]; p.spine[1] -= 0.6 * c; p.spine[2] = 0.32 * c;
    p.thighR = [0.3 - 0.95 * c, 0, -0.12 - 1.35 * c]; p.shinR = [0.35 + 1.4 * c - 1.65 * x, 0, 0]; p.footR = [-0.65 + 0.8 * c, 0, 0];
    p.thighL = [-0.25, 0, 0.1]; p.shinL = [0.35, 0, 0]; p.footL = [-0.1, 0, 0];
    return p;
  }],
  armada: [CLOSE.armada.dur, (t) => {
    // a full turn on the left foot, the straight right leg carried round at head height
    const p = G(), s = ramp(t, 0.05, 0.62), c = env(t, 0.24, 0.4, 0.5, 0.72);
    p.hips = [0, -T2 * s, 0]; p.spine[2] = 0.38 * c; p.spine[1] = -0.22 * (1 - c);
    p.thighR = [0.3 - 0.6 * c, 0, -0.12 - 1.42 * c]; p.shinR = [0.35 - 0.27 * c, 0, 0]; p.footR = [-0.65 + 0.6 * c, 0, 0];
    p.thighL = [-0.6 + 0.4 * c, 0, 0.1]; p.shinL = [0.85 - 0.5 * c, 0, 0]; p.footL = [-0.25 + 0.1 * c, 0, 0];
    p.hipsPos = [0, -0.1 + 0.06 * c, 0.02];
    p.lT = lerpA(p.lT, [0.42, 1.3, 0.05], c); p.rT = lerpA(p.rT, [-0.3, 1.2, -0.1], c);
    return p;
  }],
  meiaLua: [CLOSE.meiaLua.dur, (t) => {
    // both hands on the floor, the head down between them looking back at him, the body turned
    // about them on the left foot, the right heel swept round at his head (the compass)
    const p = G(), s = ramp(t, 0.14, 0.98), d = env(t, 0.08, 0.3, 0.76, 0.96), c = env(t, 0.28, 0.5, 0.62, 0.86);
    p.hips = [1.05 * d, -T2 * s, 0]; p.hipsPos = [0, -0.1 - 0.2 * d, 0.02];
    p.spine = [0.12 + 0.5 * d, -0.22 * (1 - d), 0]; p.head = [-0.12 + 0.45 * d, 0.2 * (1 - d), 0];
    p.thighL = [-0.6 - 0.95 * d, 0, 0.1]; p.shinL = [0.85 + 0.25 * d, 0, 0]; p.footL = [-0.25 * (1 - d), 0, 0];
    p.thighR = [0.3 + 0.9 * c - 0.9 * d * (1 - c), 0, -0.12]; p.shinR = [0.35 - 0.3 * c + 0.5 * d * (1 - c), 0, 0]; p.footR = [-0.65 * (1 - c), 0, 0];
    return handsDown(p, d);
  }],
  rasteira: [CLOSE.rasteira.dur, (t) => {
    // down on the left leg, a hand behind him on the floor, the right leg laid out low and hooked across his ankle
    const p = G(), d = env(t, 0.04, 0.24, 0.56, 0.78), c = env(t, 0.1, 0.3, 0.5, 0.72), x = ramp(t, 0.28, 0.5);
    p.hipsPos = [0, -0.1 - 0.5 * d, -0.06 * d]; p.spine = [0.12 - 0.3 * d, -0.22 + 0.5 * x * d, 0]; p.head = [-0.12 - 0.1 * d, 0.2, 0];
    p.thighL = [-0.6 - 1.0 * d, 0, 0.1 + 0.2 * d]; p.shinL = [0.85 + 1.35 * d, 0, 0]; p.footL = [-0.25, 0, 0];
    p.thighR = [0.3 - 1.75 * c, 0, -0.12 - 0.75 * c + 1.15 * x * c]; p.shinR = [0.35 - 0.3 * c, 0, 0]; p.footR = [-0.65 + 0.9 * c, 0, 0];
    p.rTW = [-0.34, 0.06, -0.28]; p.rW = d;
    return p;
  }],
  // kung fu
  horseStance: [CLOSE.horseStance.dur, (t, u) => {
    // wide and low, the back straight, the fists drawn back to the hips
    const p = fistsFree(pose0()), b = sin(TAU * u);
    p.hipsPos = [0, -0.34 + 0.008 * b, 0];
    p.thighL = [-0.95, 0, 0.7]; p.shinL = [1.2, 0, 0]; p.footL = [-0.25, 0, -0.2];
    p.thighR = [-0.95, 0, -0.7]; p.shinR = [1.2, 0, 0]; p.footR = [-0.25, 0, 0.2];
    p.spine = [0.02, 0, 0]; p.head = [0, 0, 0];
    p.lT = [0.24, 1.06 + 0.005 * b, 0.1]; p.rT = [-0.24, 1.06 + 0.005 * b, 0.1];
    p.lPole = [1, -0.4, -1]; p.rPole = [-1, -0.4, -1];
    return p;
  }],
  palmStrike: [CLOSE.palmStrike.dur, strike(0.03, CLOSE.palmStrike.hit, CLOSE.palmStrike.hit + 0.06, CLOSE.palmStrike.dur, (p, e) => {
    // the heel of the right palm driven through him from the back foot, the left hand drawn to the hip
    p.rT = lerpA(p.rT, [-0.02, 1.36, 0.7], e); p.lT = lerpA(p.lT, [0.22, 1.1, 0.06], e);
    p.spine[1] += 0.5 * e; p.chest[1] += 0.2 * e; p.hipsPos[2] += 0.14 * e; p.hipsPos[1] -= 0.08 * e; p.footR[1] = 0.4 * e;
    p.thighL[0] -= 0.25 * e; p.shinL[0] += 0.25 * e;
  })],
  chainPunch: [CLOSE.chainPunch.dur, (t) => {
    // three straight punches down the centre line, left, right, left, stepping in
    const p = G(), H = CLOSE.chainPunch.hits, e1 = env(t, H[0] - 0.12, H[0], H[0] + 0.02, H[0] + 0.1), e2 = env(t, H[1] - 0.12, H[1], H[1] + 0.02, H[1] + 0.1), e3 = env(t, H[2] - 0.12, H[2], H[2] + 0.03, H[2] + 0.2);
    const inn = ramp(t, 0.06, 0.45) * (1 - ramp(t, 0.6, 0.9));
    p.spine = [0.06, -0.05, 0]; p.chest = [0.02, 0, 0];
    p.lT = lerpA([0.05, 1.42, 0.3], [0.0, 1.46, 0.64], Math.max(e1, e3)); p.rT = lerpA([-0.05, 1.4, 0.26], [0.0, 1.46, 0.64], e2);
    p.hipsPos[2] += 0.12 * inn;
    return p;
  }],
  sideKick: [CLOSE.sideKick.dur, (t) => {
    // the knee brought up across him, the hips turned over, the heel thrust out sideways, the body laid away from it
    const p = G(), c = env(t, 0.03, 0.18, 0.4, 0.62), x = env(t, 0.16, CLOSE.sideKick.hit, CLOSE.sideKick.hit + 0.06, 0.52);
    p.hips = [0, 1.45 * c, 0]; p.spine[1] = -0.22 - 0.5 * c; p.spine[2] = 0.5 * x; p.head[1] = 0.2 - 0.9 * c;
    p.thighR = [0.3 - 1.4 * c + 1.25 * x, 0, -0.12 - 1.4 * x]; p.shinR = [0.35 + 1.5 * c - 1.75 * x, 0, 0]; p.footR = [-0.65 + 0.65 * c, 0, 0];
    p.thighL = [-0.25, 0, 0.08]; p.shinL = [0.35, 0, 0]; p.footL = [-0.1, 0, 0];
    return p;
  }],
  crescentKick: [CLOSE.crescentKick.dur, (t) => {
    // the straight leg swung up and across in an arc, from the inside out
    const p = G(), c = env(t, 0.05, 0.28, 0.44, 0.7), w = ramp(t, 0.2, 0.5);
    p.thighR = [0.3 - 2.15 * c, 0, -0.12 + (0.55 - 1.2 * w) * c]; p.shinR = [0.35 - 0.3 * c, 0, 0]; p.footR = [-0.65 + 0.5 * c, 0, 0];
    p.thighL = [-0.6 + 0.35 * c, 0, 0.1]; p.shinL = [0.85 - 0.5 * c, 0, 0]; p.spine[0] -= 0.2 * c; p.hipsPos[2] -= 0.04 * c;
    return p;
  }],
  dragonSweep: [CLOSE.dragonSweep.dur, (t) => {
    // dropped onto the left heel, both hands on the floor, a full turn with the right leg laid out behind, low
    const p = G(), s = ramp(t, 0.1, 0.82), d = env(t, 0.04, 0.24, 0.68, 0.88), c = env(t, 0.16, 0.34, 0.6, 0.8);
    p.hips = [0.45 * d, T2 * s, 0]; p.hipsPos = [0, -0.1 - 0.52 * d, 0.02];
    p.spine = [0.12 + 0.4 * d, -0.22 * (1 - d), 0]; p.head = [-0.12 - 0.2 * d, 0.2 * (1 - d), 0];
    p.thighL = [-0.6 - 1.45 * d, 0, 0.1 + 0.15 * d]; p.shinL = [0.85 + 1.45 * d, 0, 0]; p.footL = [-0.25, 0, 0];
    p.thighR = [0.3 + 0.75 * c - 1.3 * d * (1 - c), 0, -0.12]; p.shinR = [0.35 - 0.25 * c + 1.2 * d * (1 - c), 0, 0]; p.footR = [-0.65 * (1 - c), 0, 0];
    return handsDown(p, d, [0.22, 0.06, 0.34], [-0.22, 0.06, 0.34]);
  }],
  tanSao: [CLOSE.tanSao.dur, strike(0, 0.1, 0.36, CLOSE.tanSao.dur, (p, e) => {
    // the left forearm out, palm up, turning the punch aside; the right hand by the chest
    p.lT = lerpA(p.lT, [0.2, 1.46, 0.52], e); p.rT = lerpA(p.rT, [-0.02, 1.38, 0.26], e); p.spine[1] += 0.22 * e;
    p.lPole = lerpA(p.lPole, [1, -1, 0.1], e);
  })],
};
/* ---------- the parkour wall moves (ai/wallMoves.js, PLAN3 FB): the body round a root the move carries (wallRoot) ---------- */
/** Nominal lengths (s): each is played over the time its move takes (ai/wallMoves.js startWall's dur). */
const WALL_DUR = { wallRun: 1.0, wallFlip: 1.3, ticTac: 1.7, catLeap: 2.0 };
/** Running, the hands free. */
const runFree = (ph) => fistsFree(CLIPS.run[1](0, ((ph % 1) + 1) % 1));
/** Standing, the hands free, with these set. */
const standFree = (o = {}) => Object.assign(handsFree(fistsFree(stance(pose0()))), o);
/** Both hands on an edge y m above his feet, z m ahead (figure space). */
const onEdge = (p, y, z, w = 1) => {
  p.lTW = [0.2, y, z]; p.rTW = [-0.2, y, z]; p.lW = w; p.rW = w;
  return p;
};
/** The wall run, the wall to side s (+1: his left): four steps on it, the body tilted into it, the near hand brushing it. */
const wallRunClip = (s) => (t) => {
  const u = t / WALL_DUR.wallRun, e = env(u, 0.06, 0.2, 0.8, 0.95);
  const p = runFree(u * 2.5);
  p.hips = [p.hips[0] + 0.08 * e, p.hips[1] - 0.25 * s * e, p.hips[2] - 0.48 * s * e];
  p.spine = [p.spine[0], p.spine[1] + 0.2 * s * e, p.spine[2] + 0.16 * s * e];
  p.head = [p.head[0], p.head[1] + 0.1 * s * e, p.head[2] + 0.25 * s * e];
  p.hipsPos = [p.hipsPos[0] - 0.1 * s * e, p.hipsPos[1] + 0.05 * e, p.hipsPos[2]];
  const near = [0.42 * s, 1.42, 0.12];
  if (s > 0) p.lT = lerpA(p.lT, near, e);
  else p.rT = lerpA(p.rT, near, e);
  return p;
};
const WALL_CLIPS = {
  wallRun: [WALL_DUR.wallRun, wallRunClip(1)],
  wallRunR: [WALL_DUR.wallRun, wallRunClip(-1)],
  // two steps up the wall, leaning back off it, the arms thrown up; over backwards, tucked; open, down on both feet
  wallFlip: [WALL_DUR.wallFlip, (t) => {
    const u = t / WALL_DUR.wallFlip;
    const up = env(u, 0.18, 0.32, 0.42, 0.5), turn = ramp(u, 0.42, 0.8), tuck = env(u, 0.46, 0.56, 0.68, 0.8), land = env(u, 0.78, 0.86, 0.9, 1);
    const p = u < 0.2 ? runFree(u * 4) : standFree();
    const st = ramp(u, 0.2, 0.3) * (1 - ramp(u, 0.36, 0.44)); // (the first foot on the wall, then the second)
    p.hips = [-0.55 * up - T2 * turn, 0, 0];
    p.thighR = lerpA(lerpA(p.thighR, [-1.5, 0, -0.05], st), [-1.75, 0, -0.1], tuck); p.shinR = lerpA(lerpA(p.shinR, [1.1, 0, 0], st), [2.0, 0, 0], tuck);
    p.thighL = lerpA(lerpA(p.thighL, [-0.9, 0, 0.05], up), [-1.75, 0, 0.1], tuck); p.shinL = lerpA(lerpA(p.shinL, [0.9, 0, 0], up), [2.0, 0, 0], tuck);
    p.thighL = lerpA(p.thighL, [-0.7, 0, 0.08], land); p.shinL = lerpA(p.shinL, [1.2, 0, 0], land);
    p.thighR = lerpA(p.thighR, [-0.7, 0, -0.08], land); p.shinR = lerpA(p.shinR, [1.2, 0, 0], land);
    p.hipsPos = [0, -0.3 * land - 0.1 * tuck, 0];
    p.spine = [0.5 * tuck + 0.3 * land - 0.2 * up, 0, 0]; p.head = [-0.5 * up * (1 - tuck) + 0.2 * tuck, 0, 0];
    const armsUp = Math.max(up, 0) * (1 - tuck);
    p.lT = lerpA(lerpA(p.lT, [0.26, 1.95, 0.05], armsUp), [0.2, 1.05, 0.35], Math.max(tuck, land * 0.6));
    p.rT = lerpA(lerpA(p.rT, [-0.26, 1.95, 0.05], armsUp), [-0.2, 1.05, 0.35], Math.max(tuck, land * 0.6));
    return p;
  }],
  // a foot high on the wall beside him, the push off it across and up, both hands onto the edge, the pull, a knee on top, up
  ticTac: [WALL_DUR.ticTac, (t) => {
    const u = t / WALL_DUR.ticTac;
    if (u < 0.14) return runFree(u * 5);
    return keyed([
      [0.14, runFree(0.7)],
      [0.3, standFree({ hips: [0.1, -0.35, 0.3], hipsPos: [0, -0.12, 0], thighL: [-1.2, 0, 0.75], shinL: [1.0, 0, 0], thighR: [0.3, 0, -0.1], shinR: [0.6, 0, 0], spine: [0.2, 0.3, 0], lT: [0.5, 1.2, 0.1], rT: [-0.3, 1.5, 0.3] })],
      // (hanging by the hands at full stretch, a foot on the face; then the pull, the elbows over the edge)
      [0.46, onEdge(standFree({ hips: [0.05, 0.1, 0], hipsPos: [0, 0, -0.05], thighL: [-0.7, 0, 0.1], shinL: [1.0, 0, 0], thighR: [-0.2, 0, -0.1], shinR: [0.5, 0, 0], spine: [-0.05, 0, 0], head: [-0.5, 0, 0] }), 1.9, 0.42)],
      [0.62, onEdge(standFree({ hipsPos: [0, -0.05, 0.02], thighL: [-1.2, 0, 0.12], shinL: [1.6, 0, 0], thighR: [-0.5, 0, -0.12], shinR: [1.1, 0, 0], spine: [0.3, 0, 0], head: [-0.4, 0, 0] }), 1.2, 0.34)],
      [0.8, onEdge(standFree({ hipsPos: [0, -0.5, 0], thighL: [-1.7, 0, 0.12], shinL: [1.9, 0, 0], thighR: [-1.2, 0, -0.12], shinR: [2.1, 0, 0], spine: [0.6, 0, 0], head: [-0.4, 0, 0] }), 0.08, 0.3, 0.8)],
      [1, standFree()],
    ], u);
  }],
  // the jump, the arms thrown out and the knees up; onto the wall: the hands on its edge, the feet on its face under him; the pull, over the top, up
  catLeap: [WALL_DUR.catLeap, (t) => {
    const u = t / WALL_DUR.catLeap;
    if (u < 0.16) return runFree(u * 5);
    return keyed([
      [0.16, runFree(0.8)],
      [0.33, standFree({ hips: [0.25, 0, 0], hipsPos: [0, 0.05, 0], thighL: [-1.3, 0, 0.08], shinL: [1.5, 0, 0], thighR: [-1.0, 0, -0.08], shinR: [1.3, 0, 0], spine: [0.15, 0, 0], head: [-0.3, 0, 0], lT: [0.24, 1.75, 0.5], rT: [-0.24, 1.75, 0.5] })],
      [0.48, onEdge(standFree({ hips: [-0.15, 0, 0], hipsPos: [0, -0.32, -0.28], thighL: [-1.55, 0, 0.12], shinL: [1.35, 0, 0], thighR: [-1.3, 0, -0.12], shinR: [1.2, 0, 0], spine: [0.1, 0, 0], head: [-0.45, 0, 0] }), 1.2, 0.38)],
      [0.6, onEdge(standFree({ hips: [-0.05, 0, 0], hipsPos: [0, -0.2, -0.2], thighL: [-1.4, 0, 0.12], shinL: [1.5, 0, 0], thighR: [-1.0, 0, -0.12], shinR: [1.3, 0, 0], spine: [0.25, 0, 0], head: [-0.4, 0, 0] }), 1.15, 0.38)],
      [0.8, onEdge(standFree({ hipsPos: [0, -0.5, 0], thighL: [-1.7, 0, 0.12], shinL: [1.9, 0, 0], thighR: [-1.2, 0, -0.12], shinR: [2.1, 0, 0], spine: [0.6, 0, 0], head: [-0.4, 0, 0] }), 0.08, 0.3, 0.8)],
      [1, standFree()],
    ], u);
  }],
};
export const WALL_CLIP = Object.fromEntries(Object.keys(WALL_CLIPS).map((k) => [k, 1]));
/** The hand-to-hand clips: [duration, pose(t, u)]. */
const MELEE_CLIPS = {
  guard: [1.2, (t, u) => boxGuard(pose0(), TAU * u)],
  fistsUp: [0.5, (t) => lerpPose(handsFree(fistsFree(stance(pose0()))), G(), sm01(t / 0.5))],
  jab: [MELEE.jab.dur, strike(0.02, MELEE.jab.hit, MELEE.jab.hit + 0.04, MELEE.jab.dur, (p, e) => {
    p.lT = lerpA(p.lT, [0.04, 1.5, 0.66], e); p.spine[1] -= 0.12 * e; p.hipsPos[2] += 0.06 * e; p.lPole = [1, -0.6, -0.1];
  })],
  cross: [MELEE.cross.dur, strike(0.04, MELEE.cross.hit, MELEE.cross.hit + 0.05, MELEE.cross.dur, (p, e) => {
    p.rT = lerpA(p.rT, [-0.02, 1.5, 0.62], e); p.spine[1] += 0.5 * e; p.chest[1] += 0.25 * e; p.footR[1] = 0.4 * e; p.hipsPos[2] += 0.06 * e;
  })],
  hook: [MELEE.hook.dur, (t) => {
    const p = G(), w = env(t, 0, 0.12, 0.14, 0.24), e = env(t, 0.12, MELEE.hook.hit, MELEE.hook.hit + 0.04, MELEE.hook.dur);
    p.rT = lerpA(lerpA(p.rT, [-0.4, 1.48, 0.22], w), [0.08, 1.5, 0.42], e);
    p.rPole = lerpA(p.rPole, [-1, 0.5, -0.2], Math.max(w, e)); p.spine[1] += 0.65 * e - 0.15 * w; p.chest[1] += 0.2 * e;
    return p;
  }],
  uppercut: [MELEE.uppercut.dur, (t) => {
    const p = G(), dip = env(t, 0, 0.12, 0.15, 0.3), e = env(t, 0.15, MELEE.uppercut.hit, MELEE.uppercut.hit + 0.04, MELEE.uppercut.dur);
    p.rT = lerpA(lerpA(p.rT, [-0.12, 1.12, 0.26], dip), [-0.03, 1.64, 0.42], e);
    p.hipsPos[1] += -0.1 * dip + 0.05 * e; p.spine[0] -= 0.15 * e; p.spine[1] += 0.35 * e; p.rPole = [-1, -1, 0.2];
    return p;
  }],
  frontKick: [MELEE.frontKick.dur, (t) => {
    const p = G(), c = env(t, 0.04, 0.2, 0.42, 0.62), x = env(t, 0.2, MELEE.frontKick.hit, MELEE.frontKick.hit + 0.06, 0.5);
    p.thighR = [0.3 - 1.85 * c, 0, -0.08]; p.shinR = [0.35 + 1.6 * c - 1.75 * x, 0, 0]; p.footR = [-0.65 + 0.9 * c, 0, 0];
    p.thighL = [-0.25, 0, 0.08]; p.shinL = [0.35, 0, 0]; p.footL = [-0.1, 0, 0]; p.spine[0] -= 0.25 * c; p.hipsPos[2] -= 0.05 * c;
    return p;
  }],
  roundKick: [MELEE.roundKick.dur, (t) => {
    const p = G(), c = env(t, 0.05, 0.25, 0.5, 0.75), x = env(t, 0.25, MELEE.roundKick.hit, MELEE.roundKick.hit + 0.06, 0.6);
    p.hips = [0, 1.0 * c, 0]; p.spine[1] -= 0.6 * c; p.spine[2] = 0.35 * c;
    p.thighR = [0.3 - 0.8 * c, 0, -0.12 - 1.25 * c]; p.shinR = [0.35 + 1.5 * c - 1.65 * x, 0, 0]; p.footR = [-0.65 + 0.8 * c, 0, 0];
    p.thighL = [-0.25, 0, 0.1]; p.shinL = [0.35, 0, 0]; p.footL = [-0.1, 0, 0];
    return p;
  }],
  lowKick: [MELEE.lowKick.dur, (t) => {
    const p = G(), c = env(t, 0.04, MELEE.lowKick.hit, MELEE.lowKick.hit + 0.05, MELEE.lowKick.dur);
    p.hips = [0, 0.55 * c, 0]; p.spine[1] -= 0.35 * c;
    p.thighR = [0.3 - 0.7 * c, 0, -0.12 - 0.55 * c]; p.shinR = [0.35 - 0.15 * c, 0, 0]; p.footR = [-0.65 + 0.5 * c, 0, 0];
    return p;
  }],
  block: [MELEE.block.dur, strike(0, 0.12, 0.42, MELEE.block.dur, (p, e) => {
    p.lT = lerpA(p.lT, [0.09, 1.68, 0.22], e); p.rT = lerpA(p.rT, [-0.09, 1.68, 0.2], e); p.head[0] += 0.2 * e;
    p.lPole = lerpA(p.lPole, [1, -0.3, 0.6], e); p.rPole = lerpA(p.rPole, [-1, -0.3, 0.6], e);
  })],
  slip: [MELEE.slip.dur, strike(0, 0.12, 0.3, MELEE.slip.dur, (p, e) => {
    p.hipsPos[1] -= 0.14 * e; p.spine[2] = 0.3 * e; p.spine[0] += 0.15 * e; p.thighL[0] -= 0.2 * e; p.thighR[0] -= 0.2 * e; p.shinL[0] += 0.3 * e; p.shinR[0] += 0.3 * e;
  })],
  clinch: [MELEE.clinch.dur, (t, u) => clinchPose(pose0(), TAU * u)],
  clinch_d: [MELEE.clinch.dur, (t, u) => clinchPose(pose0(), TAU * u + 1)],
  hipThrow: [MELEE.hipThrow.dur, (t) => keyed(throwKeys(MELEE.hipThrow.dur, 0, MELEE.hipThrow.hit), t)],
  hipThrow_d: [MELEE.hipThrow.dur, (t) => keyed(thrownKeys(MELEE.hipThrow.dur, 0.1, MELEE.hipThrow.hit, MELEE.hipThrow.land), t)],
  shoulderThrow: [MELEE.shoulderThrow.dur, (t) => keyed(throwKeys(MELEE.shoulderThrow.dur, 0.25, MELEE.shoulderThrow.hit), t)],
  shoulderThrow_d: [MELEE.shoulderThrow.dur, (t) => keyed(thrownKeys(MELEE.shoulderThrow.dur, 0.3, MELEE.shoulderThrow.hit, MELEE.shoulderThrow.land), t)],
  footSweep: [MELEE.footSweep.dur, (t) => keyed(sweepKeys(MELEE.footSweep.dur, MELEE.footSweep.hit), t)],
  footSweep_d: [MELEE.footSweep.dur, (t) => keyed(sweptKeys(MELEE.footSweep.dur, MELEE.footSweep.hit, MELEE.footSweep.land), t)],
  hitHead: [REACT.hitHead.dur, strike(0, 0.06, 0.12, REACT.hitHead.dur, (p, e) => {
    p.head[0] += 0.5 * e; p.head[1] += 0.3 * e; p.neck[0] += 0.15 * e; p.chest[0] -= 0.15 * e; p.hipsPos[2] -= 0.06 * e; p.lT[1] -= 0.1 * e;
  })],
  hitBody: [REACT.hitBody.dur, strike(0, 0.08, 0.22, REACT.hitBody.dur, (p, e) => {
    p.spine[0] += 0.5 * e; p.head[0] -= 0.2 * e; p.hipsPos[2] -= 0.08 * e; p.lT = lerpA(p.lT, [0.08, 1.2, 0.25], e); p.rT = lerpA(p.rT, [-0.08, 1.2, 0.24], e);
  })],
  knockDown: [REACT.knockDown.dur, (t) => keyed(KNOCK_K, t)],
  downed: [2.6, (t, u) => lying(pose0(), TAU * u)],
  getUp: [REACT.getUp.dur, (t) => keyed(GETUP_K, t)],
  ...CLOSE_CLIPS,
  ...MARTIAL_CLIPS,
  // (the parkour wall moves ride with them: clips played once, the hands free)
  ...WALL_CLIPS,
};
export const MELEE_CLIP = Object.fromEntries(Object.keys(MELEE_CLIPS).map((k) => [k, 1]));
const MELEE_LOOP = { guard: 1, clinch: 1, clinch_d: 1, downed: 1, pinHold: 1, pinned: 1, pinnedFront: 1, ginga: 1, horseStance: 1 };
const MELEE_ONCE = Object.fromEntries(Object.keys(MELEE_CLIPS).filter((k) => !MELEE_LOOP[k]).map((k) => [k, 1]));
const MELEE_LABELS = {
  guard: 'Guard (boxing)', fistsUp: 'Fists up', ...Object.fromEntries(Object.entries(MELEE).map(([k, v]) => [k, v.label])),
  ...Object.fromEntries(Object.entries(REACT).map(([k, v]) => [k, v.label])), downed: 'Down (on his back)',
  clinch_d: 'Clinch (held)', hipThrow_d: 'Hip throw (thrown)', shoulderThrow_d: 'Shoulder throw (thrown)', footSweep_d: 'Foot sweep (swept)',
  // (ai/closeCombat.js)
  ...Object.fromEntries(Object.entries(CLOSE).map(([k, v]) => [k, v.label])), ...Object.fromEntries(Object.entries(CLOSE_REACT).map(([k, v]) => [k, v.label])),
  wallRun: 'Wall run (the wall on his left)', wallRunR: 'Wall run (the wall on his right)', wallFlip: 'Wall flip', ticTac: 'Tic-tac (off a wall up to a ledge)', catLeap: 'Cat leap (to a ledge, the climb-up)',
  wristLock_d: 'Wrist lock (disarmed)', holsterStrip_d: 'Holster stripped', tackle_d: 'Tackled', doubleLeg_d: 'Taken down (double-leg)', pin_d: 'Pinned (pinned down)', turnOver_d: 'Turned over', pinHold: 'Holding him down',
};
/** Unarmed (weapon 'fists'): what each clip becomes (the rest: the empty-handed versions). */
const FIST_AS = { aim: 'guard', shoot: 'guard', crouchAim: 'guard', crouchShoot: 'guard', kneelAim: 'guard', kneelShoot: 'guard', knifeReady: 'guard', stab: 'jab', flame: 'guard', reload: 'guard', idle: 'guard', proneShoot: 'proneAim' };
/** With a weapon the close-combat code has him hold (setCloseCombatWeapon): what each clip becomes. */
const CC_AS = {
  knife: { guard: 'knifeReady', idle: 'knifeReady', aim: 'knifeReady', stab: 'stab' },
  pistol: { guard: 'pistolHold', idle: 'pistolHold', aim: 'pistolHold' },
};

/* ---------- gear: where each weapon is carried, dropping it, the pack off, picking things up ---------- */
/**
 * Where a weapon rides when it is put away (ai/weapons.js CARRY): the long guns slung across the
 * back (the clips' sling2), the pistol in a holster on the right hip, the flame gun's wand clipped
 * at the right side (its hose to the tanks); the weapon bone's place there (chest space: the butt
 * point, the barrel's direction, its top), for the put-away clip that takes it there (hipHolster).
 */
const HIP_SLOT = {
  pistol: { butt: [-0.235, 1.27, 0.0], dir: [0.0, -1, 0.06], up: [0, 0.06, 1] },
  torch: { butt: [-0.3, 1.32, -0.2], dir: [0.02, -0.82, 0.57], up: [0, 0.57, 0.82] },
};
/** Putting a pistol into its holster, the flame gun's wand onto its clip (u: 0 in hand .. 1 put away), as holster() does the rifle. */
function hipHolster(kind, u) {
  const H = HIP_SLOT[kind];
  const p = stance(pose0());
  p.cw = sm01(u / 0.75);
  p.cButt = H.butt.slice(); p.cDir = H.dir.slice(); p.cUp = H.up.slice();
  p.lG = p.lH = 1 - sm01(u / 0.3);
  p.lT = FREE_L.slice();
  p.rG = p.rH = 1 - sm01((u - 0.75) / 0.22);
  p.rT = FREE_R.slice();
  p.rPole = [-1, -0.3, -0.6];
  p.head = [0.25 * env(u, 0.3, 0.5, 0.8, 1), 0, 0];
  return p;
}
/** Dropping the weapon in his hands (lets go at DROP_T), the hands up into the guard after. */
export const DROP_T = 0.32;
function dropWeaponPose(t) {
  const p = stance(pose0());
  const r = sm01((t - DROP_T) / 0.12); // let go
  const g = sm01((t - 0.45) / 0.35); // fists up
  // the weapon held out a little and down, then let fall (the clip leaves it there: it is on the ground by then)
  p.wOff = [0, -0.12 * sm01(t / DROP_T), 0.12 * sm01(t / DROP_T)]; p.wRot = [0.35 * sm01(t / DROP_T), 0, 0];
  p.rG = p.rH = p.lG = p.lH = 1 - r;
  const G0 = boxGuard(pose0());
  p.rT = lerpA([-0.2, 1.0, 0.35], G0.rT, g); p.lT = lerpA([0.2, 1.0, 0.35], G0.lT, g);
  p.lPole = lerpA([1, -0.5, -0.25], G0.lPole, g); p.rPole = lerpA([-1, -0.45, -0.35], G0.rPole, g);
  for (const k of ['hipsPos', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR', 'spine', 'head']) p[k] = lerpA(p[k], G0[k], g);
  p.sling2 = r; // (no weapon left on the weapon bone: it goes where the empty-handed clips have it)
  return p;
}
/** Picking something small up (a pistol, the knife): one knee bent, the right hand down to it, up again. */
export const PICK_T = { pickup: 0.62, pickupOne: 0.5, rollPickup: 0.6 };
function pickupOnePose(t) {
  const p = pose0();
  const e = env(t, 0, 0.35, 0.6, 1.0);
  const c = crouchLegs(pose0());
  for (const k of ['hipsPos', 'thighR', 'thighL', 'shinR', 'shinL', 'footR', 'footL']) p[k] = c[k].map((v) => v * e * 0.85);
  p.spine = [0.6 * e, 0, 0]; p.chest = [0.25 * e, 0, 0]; p.head = [-0.3 * e, 0, 0];
  fistsFree(p);
  p.rT = lerpA([-0.25, 0.97, 0.07], [-0.12, 1.08, 0.58], e); p.lT = lerpA([0.25, 0.97, 0.07], [0.22, 1.12, 0.3], e);
  p.rPole = [-0.4, -0.2, -1]; p.lPole = [1, -0.4, -0.3];
  return p;
}
/**
 * The pack off: the right hand to the chest and waist buckles, the right shoulder strap off (the
 * pack sags to his left), the left one off, the pack swung round to the front in both hands,
 * lowered to the ground in front of him, and up again.
 */
const PACK_OFF_T = 4.2;
const PACK_K = (() => {
  const k = (o, lw = 0) => {
    const p = stance(pose0());
    handsFree(p);
    p.sling2 = 1;
    p.lW = p.rW = lw;
    return Object.assign(p, o);
  };
  const low = (e) => {
    const c = crouchLegs(pose0());
    const o = {};
    for (const n of ['hipsPos', 'thighR', 'thighL', 'shinR', 'shinL', 'footR', 'footL']) o[n] = c[n].map((v) => v * e);
    return o;
  };
  const front = [0, 0.98, 0.36], ground = [0, 0.2, 0.5];
  return [
    [0, k({})],
    [0.45, k({ rT: [-0.02, 1.32, 0.22], rPole: [-1, -0.8, 0], head: [0.35, 0, 0] })], // the chest strap
    [0.8, k({ rT: [0.0, 1.0, 0.2], rPole: [-1, -0.8, 0], head: [0.4, 0, 0] })], // the waist belt
    [1.3, k({ rT: [-0.14, 1.45, 0.14], rPole: [-1, -0.5, 0.2], head: [0.1, -0.3, 0] })], // the right strap
    [1.75, k({ rT: [-0.3, 1.3, -0.08], chest: [0, 0, -0.18], head: [0.05, -0.4, 0], bagP: [-0.04, 1.16, -0.27], bagR: [0, 0, 0.3] })], // off the right shoulder
    [2.2, k({ lT: [0.14, 1.45, 0.14], lPole: [1, -0.5, 0.2], rT: FREE_R.slice(), chest: [0, 0, 0.1], head: [0.1, 0.3, 0], bagP: [-0.04, 1.16, -0.27], bagR: [0, 0, 0.3] })], // the left strap
    [2.7, k({ head: [0.2, 0.4, 0], chest: [0, 0.3, 0], bagP: [0.3, 1.05, -0.02], bagR: [0, 1.4, 0.1], lTW: [0.38, 1.1, 0.12], rTW: [0.22, 1.05, 0.2] }, 1)], // swung round to the front
    [3.2, k({ head: [0.35, 0, 0], bagP: front, bagR: [0, Math.PI, 0], lTW: [0.18, 1.0, 0.36], rTW: [-0.18, 1.0, 0.36] }, 1)],
    [3.85, k({ ...low(1), spine: [0.55, 0, 0], head: [-0.2, 0, 0], bagP: ground, bagR: [0, Math.PI, 0], lTW: [0.18, 0.24, 0.5], rTW: [-0.18, 0.24, 0.5] }, 1)], // down in front of him
    [PACK_OFF_T, k({ ...low(0.7), spine: [0.35, 0, 0], bagP: ground, bagR: [0, Math.PI, 0], lTW: [0.18, 0.5, 0.45], rTW: [-0.18, 0.5, 0.45] }, 0)],
  ];
})();
/* ---------- acts (sim/acts.js): the charge, the pack back on, sitting, bound hands, a spear, a cutter, a bow ---------- */
/* the bow's hand points (figure space, the wrists): its rig file's (bows.rig.json carry.*, ai/archery.js CARRY; WP-ARMS2): on
   his back over the left shoulder (backHand), held low before him (lowHand), the string hand at the quiver (quiverHand) */
const BOW_BACK_HAND = BOW_CARRY.backHand;
const BOW_LOW_HAND = BOW_CARRY.lowHand;
const QUIVER_HAND = BOW_CARRY.quiverHand;
/** The bow's grip set before his chest for the nock (figure space, on the aim's line below it): then out to ai/archery.js bowGrip as he draws. */
const BOW_SET = BOW_CARRY.set;
/**
 * The wrist from a hand's grip point (figure space) with the forearm along the aim: the bow hand's, the string hand's (the
 * file's draw.wristL, wristR: the wrist from the hand's hold 10.2 cm since WP-HANDS3 gave the palm a man's length; the
 * string hand's as his hand is turned at full draw).
 */
export const BOW_WRIST = {
  get L() {
    return BOW.wristL;
  },
  get R() {
    return BOW.wristR;
  },
};
const mix3 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
/**
 * The bow on his back (the chest bone's frame): flat across it, the grip between the shoulder blades, the upper tip over his
 * left shoulder (the file's carry.back: where the grip is, figure space; carry.backUp: the limbs' way).
 */
export function bowBack() {
  const y = new THREE.Vector3(...BOW_CARRY.backUp).normalize(), x = y.clone().cross(new THREE.Vector3(0, 0, 1)).normalize();
  return { p: new THREE.Vector3(...BOW_CARRY.back).sub(REST.chest), q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y))) };
}
const BOW_BACK = bowBack();
/** The bow taken off his back (t s into bowTake): the left hand over his shoulder, closing on it, bringing it round low before him. */
export function bowTakePose(t) {
  const p = handsFree(stance(pose0()));
  p.sling2 = 1;
  const u = t / bowTimes().take;
  const L = u < TAKE_GRAB ? mix3(FREE_L, BOW_BACK_HAND, sm01(u / TAKE_GRAB)) : mix3(BOW_BACK_HAND, BOW_LOW_HAND, sm01((u - TAKE_GRAB) / (1 - TAKE_GRAB)));
  const look = env(u, 0.1, 0.35, 0.55, 0.8);
  p.head = [0, 0.35 * look, 0];
  HANDS_FRONT(p, L, FREE_R.slice());
  p.lPole = [1, 0.4 * look, -0.2];
  return p;
}
/** The bow put back on his back (t s into bowStow): the take played backwards, the left hand over his shoulder, letting go of it there (WP-ARMS2). */
export function bowStowPose(t) {
  return bowTakePose(Math.max(0, bowTimes().stow - t));
}
/** The shot at t s into bowDraw (ai/archery.js bowPhase): the bow hand on the aim, the string hand from the quiver to the string and back to the anchor. */
export function bowDrawPose(t) {
  const p = handsFree(stance(pose0()));
  p.sling2 = 1;
  const S = bowPhase(t);
  // (the bow set before his chest for the nock, in the string hand's reach; pushed out to the aim as he draws)
  const G = mix3(BOW_SET, bowGrip(), S.loosed ? 1 : S.draw);
  const nockSet = [BOW_SET[0], BOW_SET[1], BOW_SET[2] - BOW.brace - 0.05];
  const L = mix3(BOW_LOW_HAND, add3(G, BOW_WRIST.L), S.raise);
  let R;
  if (S.fetch < 1) R = mix3(FREE_R, QUIVER_HAND, S.fetch);
  else if (S.fetch < 2) R = mix3(QUIVER_HAND, add3(nockSet, BOW_WRIST.R), S.fetch - 1);
  else if (!S.loosed) R = add3(mix3(nockSet, bowAnchor(), S.draw), BOW_WRIST.R);
  else {
    // (the loose: the hand on back past the jaw, then down to his side as the bow comes down)
    const f = sm01(S.since / Math.max(0.03, BOW.loose * 2));
    R = mix3(FREE_R, add3(add3(bowAnchor(), BOW_WRIST.R), [-0.03 * f, 0.01 * f, -0.07 * f]), S.raise);
  }
  // side-on to the target (the hips and legs turned, his left shoulder to it), the head turned back along the aim (the
  // file's draw.turnHips, turnChest, turnNeck, turnHead: his face on the aim, the anchor under his jaw; nod: the chin down)
  p.hips = [0, BOW.turnHips * S.turn, 0];
  p.chest = [0, BOW.turnChest * S.turn, 0];
  p.neck = [0, BOW.turnNeck * S.turn, 0];
  p.head = [BOW.nod * S.raise, BOW.turnHead * S.turn, 0];
  HANDS_FRONT(p, L, R);
  p.lPole = [1, -0.15, 0.1];
  p.rPole = mix3([-1, -0.7, 0.1], [-0.2, 0.05, -1], S.raise);
  return p;
}
/* the blowpipe (FEAT-239, ai/blowpipe.js: its times and points from the blowpipe's rig file; operator/blowpipeRig.js) */
/** The wrist from its grip point on the tube (the tube on the hand's fingers from below, the forearm along it): its rig file's hold.wristR, wristL (live). */
export const PIPE_WRIST = {
  get R() {
    return HOLD.wristR;
  },
  get L() {
    return HOLD.wristL;
  },
};
/** The right wrist at the pipe on his back (over his right shoulder: ai/blowpipe.js backHand) and the wrists holding it low before him, on its grips (figure space; FEAT-240: from its rig file's hold.*). */
const PIPE_BACK_HAND = () => backHand();
const PIPE_LOW_R = () => add3(lowGrips().R, HOLD.wristR), PIPE_LOW_L = () => add3(lowGrips().L, HOLD.wristL);
/** The pipe taken off his back (t s into blowTake): the right hand over his right shoulder, closing on it, the left hand meeting it before him, held low. */
export function blowTakePose(t) {
  const p = handsFree(stance(pose0()));
  p.sling2 = 1;
  const u = t / pipeTimes().take;
  const R = u < PIPE_GRAB ? mix3(FREE_R, PIPE_BACK_HAND(), sm01(u / PIPE_GRAB)) : mix3(PIPE_BACK_HAND(), PIPE_LOW_R(), sm01((u - PIPE_GRAB) / (1 - PIPE_GRAB)));
  const L = mix3(FREE_L, PIPE_LOW_L(), sm01((u - PIPE_GRAB) / (1 - PIPE_GRAB)));
  const look = env(u, 0.05, 0.3, 0.45, 0.75);
  p.head = [0, -0.35 * look, 0];
  HANDS_FRONT(p, L, R);
  p.rPole = [-1, 0.4 * look, -0.2];
  return p;
}
/** The shot at t s into blowShot (ai/blowpipe.js pipePhase): both hands on the tube, raised to the lips and level on the aim; the breath in, the puff. */
export function blowShotPose(t) {
  const p = handsFree(stance(pose0()));
  p.sling2 = 1;
  const S = pipePhase(t);
  const G = pipeGrips();
  const R = mix3(PIPE_LOW_R(), add3(G.R, PIPE_WRIST.R), S.raise);
  const L = mix3(PIPE_LOW_L(), add3(G.L, PIPE_WRIST.L), S.raise);
  // (the head along the tube: the chin a little down to it; the chest filling with the breath, emptying in the puff)
  p.head = [0.05 * S.raise, 0, 0];
  p.chest = [-0.04 * S.breath, 0, 0];
  p.spine = [0.03 * S.raise, 0, 0];
  HANDS_FRONT(p, L, R);
  p.lPole = [1, -0.6, 0];
  p.rPole = [-1, -0.8, 0];
  return p;
}
/* spanning the crossbow by hand (FEAT-249, WP-SPAN; ai/crossbow.js SPAN: its rig file's span.*; operator/crossbowSpan.js
   where it is braced and where the hands go on it): the clip's points are where the hands' grips go (the wrists solved
   to put them there), the feet where he stands with it (the guard he holds a hand weapon in: swordGuard) throughout */
/** The bones' figure-space matrices for a solved pose (the rest turns are none: each bone at its rest offset). */
function poseMats(out) {
  const M = { hips: new THREE.Matrix4().compose(out.hipsPos, out.hips, _ONE) };
  for (const [n, par] of [['spine', 'hips'], ['chest', 'spine'], ['upperArmR', 'chest'], ['foreArmR', 'upperArmR'], ['handR', 'foreArmR'], ['upperArmL', 'chest'], ['foreArmL', 'upperArmL'], ['handL', 'foreArmL'], ['thighR', 'hips'], ['shinR', 'thighR'], ['footR', 'shinR'], ['thighL', 'hips'], ['shinL', 'thighL'], ['footL', 'shinL']])
    M[n] = M[par].clone().multiply(new THREE.Matrix4().compose(REST[n].clone().sub(REST[par]), out[n], _ONE));
  return M;
}
/** A hand's grip point in its bone's frame (the right fist's; the left its mirror): where the fingers close. */
export const HAND_GRIP = { R: K_G0.clone(), L: new THREE.Vector3(-K_G0.x, K_G0.y, K_G0.z) };
let SPAN_REF = null;
/**
 * Where he stands with the crossbow before and after (figure space; the guard he holds it in, clipName: swordGuard): his
 * ankles (the feet stay there), his hands' grips (they start and end there), his front foot (the stirrup over its toes).
 */
function spanRef() {
  if (SPAN_REF) return SPAN_REF;
  const c = CLIPS.swordGuard;
  const p = c ? c[1](0, 0) : HANDS_FRONT(handsFree(stance(pose0())), FREE_L.slice(), FREE_R.slice());
  const M = poseMats(solve(p));
  const at = (n) => new THREE.Vector3().setFromMatrixPosition(M[n]).toArray();
  const ankleR = at('footR'), ankleL = at('footL');
  const trunk = {};
  for (const k of ['hipsPos', 'hips', 'spine', 'chest', 'neck', 'head']) trunk[k] = p[k].slice();
  SPAN_REF = { trunk, ankleR, ankleL, front: ankleR[2] > ankleL[2] ? 'R' : 'L', gripR: HAND_GRIP.R.clone().applyMatrix4(M.handR).toArray(), gripL: HAND_GRIP.L.clone().applyMatrix4(M.handL).toArray() };
  return SPAN_REF;
}
/** His front foot as he stands with the crossbow ('R' or 'L'): the stirrup is set over its toes. */
export const spanFoot = () => spanRef().front;
/** Solve the pose with each hand's grip on its point (figure space): the wrists moved by what the grips miss (three passes). */
function gripsTo(p, L, R) {
  HANDS_FRONT(p, L.slice(), R.slice());
  for (let i = 0; i < 3; i++) {
    const M = poseMats(solve(p));
    for (const [s, G] of [['L', L], ['R', R]]) {
      const g = HAND_GRIP[s].clone().applyMatrix4(M['hand' + s]);
      const w = p[s.toLowerCase() + 'TW'];
      for (let k = 0; k < 3; k++) w[k] += Math.max(-0.08, Math.min(0.08, G[k] - g.getComponent(k)));
    }
  }
  return p;
}
/** A point of the braced crossbow (its frame) in figure space. */
const braced = (F, v) => new THREE.Vector3(v[0], v[1], v[2]).applyQuaternion(F.q).add(F.p).toArray();
/**
 * Spanning at t s into xbowSpanStirrup / xbowSpanLever (ai/crossbow.js xbowPhase, its steps): the crossbow set down
 * (brace), the hands to the string or the lever (hook), the string drawn to the latch (draw), a bolt from the quiver
 * (fetch) laid in the groove (lay), the crossbow lifted back into his hand (lift). His feet where he stood with it.
 */
export function xbowSpanPose(t, by = 'stirrup') {
  const p = handsFree(stance(pose0()));
  p.sling2 = 1;
  const T = spanTimes();
  const ph = xbowPhase(Math.max(XBOW.loose, XBOW.spanAfter) + Math.min(t, T.clip - 1e-6));
  const { step, u } = ph;
  const ref = spanRef();
  const F = braceFrame(by, ref['ankle' + ref.front]);
  const grip = braced(F, [0, 0, 0]);
  const lever = by === 'lever';
  // (the hands' points: the string's (or the handle's) on the crossbow's frame, mirrored for the left)
  const onString = (k) => {
    const h = SPAN.hook0.map((v, i) => v + (SPAN.hook1[i] - v) * k);
    return { L: braced(F, h), R: braced(F, [-h[0], h[1], h[2]]) };
  };
  const handle = (phi) => braced(F, leverAt(phi).H.toArray());
  const sw = SPAN.swing, hold = braced(F, SPAN.hold);
  const hooked = lever ? { L: hold, R: handle(sw[0]) } : onString(0);
  // (drawn a little past the latch: the string caught on it)
  const drawn = lever ? { L: hold, R: handle(sw[1] + 0.04) } : onString(1.04);
  const groove = braced(F, SPAN.groove);
  // (the string on the latch: his left hand steadies the crossbow by its butt (in the stirrup) or keeps the fore-end)
  const steady = lever ? hold : braced(F, SPAN.steady);
  let L, R, bend;
  const e = sm01(u);
  if (step === 'brace') (L = ref.gripL), (R = mix3(ref.gripR, grip, e)), (bend = 0.55 * e);
  else if (step === 'hook') (L = mix3(ref.gripL, hooked.L, e)), (R = mix3(grip, hooked.R, e)), (bend = 0.55 + 0.45 * e);
  else if (step === 'draw') {
    if (lever) (L = hold), (R = handle(sw[0] + (sw[1] + 0.04 - sw[0]) * e));
    else ({ L, R } = onString(1.04 * e));
    bend = 1 - 0.15 * e;
  } else if (step === 'fetch') (L = mix3(drawn.L, steady, sm01(u / 0.4))), (R = mix3(drawn.R, SPAN.quiver, sm01(u / SPAN.grab))), (bend = lever ? 0.85 : 0.85 - 0.5 * env(u, 0, 0.4, 0.7, 1));
  else if (step === 'lay') (L = steady), (R = mix3(SPAN.quiver, groove, e)), (bend = 0.85);
  else {
    // (the lift: his right hand back on the grip, the crossbow up into it and carried; the left hand let go)
    const k = sm01((u - 0.3) / 0.7);
    L = mix3(steady, ref.gripL, sm01(u / 0.6));
    R = u < 0.3 ? mix3(groove, grip, sm01(u / 0.3)) : mix3(grip, ref.gripR, k);
    bend = 0.85 * (1 - k);
  }
  // bent over it from the guard he stood in: the hips down and back, the back stooped, the head up to the work (at the
  // lever, leant out to the handle as he takes it, up as he pulls it back); the feet planted, the knees out
  const out = step === 'hook' ? e : step === 'draw' ? 1 - e : 0;
  const b = lever ? bend * (0.35 + 0.45 * out) : bend, tr = ref.trunk;
  p.hipsPos = add3(tr.hipsPos, [0, -0.46 * b, -0.2 * b]);
  p.hips = add3(tr.hips, [0.95 * b, 0, 0]);
  p.spine = add3(tr.spine, [0.4 * b, 0, 0]);
  p.chest = add3(tr.chest, [0.25 * b, 0, 0]);
  p.neck = add3(tr.neck, [-0.25 * b, 0, 0]);
  p.head = add3(tr.head, [-0.2 * b, 0, 0]);
  p.lFT = ref.ankleL.slice();
  p.rFT = ref.ankleR.slice();
  p.lFW = p.rFW = 1;
  // (the knee over the stirrup out of the crossbow's way)
  p.lKnee = [ref.front === 'L' ? 0.8 : 0.3, 0, 1];
  p.rKnee = [ref.front === 'R' ? -0.8 : -0.3, 0, 1];
  gripsTo(p, L, R);
  p.lPole = [1, -0.6, 0.1];
  p.rPole = [-1, -0.6, 0.1];
  return p;
}
const HANDS_FRONT = (p, l, r, w = 1) => {
  p.lW = p.rW = w;
  p.lTW = l;
  p.rTW = r;
  p.lPole = [1, -0.7, 0.1];
  p.rPole = [-1, -0.7, 0.1];
  return p;
};
function seated(p) {
  p.hipsPos = [0, -0.5, -0.04]; p.thighR = [-1.5, 0, -0.06]; p.thighL = [-1.5, 0, 0.06]; p.shinR = [1.5, 0, 0]; p.shinL = [1.5, 0, 0];
  return p;
}
/* ---------- the drill (ai/formations.js, sim/formations.js): shields locked, overhead, pikes levelled ---------- */
/**
 * A man in a formation's stance (u the clip's loop; walk: in step, the legs walking). The shield
 * and the pike are the outfit's (setDrillStance puts them where the stance holds them); the hands
 * here go to their grips:
 *   shieldFront  the scutum square before him, the left fist on its grip behind the boss, the gladius low at the right
 *   shieldOver   both arms up, the shield flat over his head (the testudo's roof)
 *   shieldHigh   the shield up and forward over the front man's head (a shield wall's second rank)
 *   shieldRest   the shield grounded at his left side
 *   pikeLevel    the pike levelled along his right side at the hip, the right hand back on the shaft, the left forward
 *   pikeUp       the pike upright at his right side
 *   pilumThrow   the pilum (in the right hand) drawn back high and thrown, the shield held out at the left
 */
export function drillPose(name, u = 0, walk = false) {
  const p = handsFree(stance(pose0()));
  const f = TAU * u;
  if (walk) walkLegs(p, f, 0.32);
  p.sling2 = 1;
  if (name === 'shieldOver') {
    p.spine = [0.06, 0, 0];
    p.head = [-0.05, 0, 0];
    return HANDS_FRONT(p, [0.13, 1.82, 0.14], [-0.13, 1.82, 0.14]);
  }
  if (name === 'shieldHigh') {
    p.spine = [0.1, 0, 0];
    return HANDS_FRONT(p, [0.1, 1.48, 0.3], [-0.2, 1.05, 0.22]);
  }
  if (name === 'shieldRest') return HANDS_FRONT(p, [0.3, 1.0, 0.08], [-0.24, 0.98, 0.1]);
  if (name === 'pikeLevel') {
    p.spine = [0.14, 0, 0];
    p.thighL = [-0.25, 0, 0.05]; p.shinL = [0.2, 0, 0];
    return HANDS_FRONT(p, [-0.06, 1.2, 0.38], [-0.13, 1.18, -0.32]);
  }
  if (name === 'pikeUp') return HANDS_FRONT(p, [-0.15, 1.42, 0.16], [-0.19, 1.12, 0.15]);
  // shieldFront (and a side's, the rear's: the same, he faces out)
  p.spine = [0.12, 0, 0];
  p.thighL = walk ? p.thighL : [-0.2, 0, 0.06];
  p.shinL = walk ? p.shinL : [0.18, 0, 0];
  return HANDS_FRONT(p, [0.12, 1.08, 0.3], [-0.22, 1.02, 0.24 + 0.04 * Math.sin(f)]);
}
function pilumPose(t) {
  const p = drillPose('shieldRest', 0);
  const back = env(t, 0, 0.3, 0.4, 0.45), fwd = env(t, 0.4, 0.55, 0.65, 0.9);
  p.spine = [0.1 * fwd, -0.35 * back + 0.35 * fwd, 0];
  p.thighL = [-0.35 * fwd, 0, 0];
  p.shinL = [0.3 * fwd, 0, 0];
  return HANDS_FRONT(p, [0.3, 1.1, 0.3], [-0.22, 1.55 + 0.15 * back - 0.25 * fwd, -0.25 * back + 0.55 * fwd]);
}
const DRILL_CLIPS = {
  shieldFront: [2.4, (t, u) => drillPose('shieldFront', u)],
  shieldFrontWalk: [1.1, (t, u) => drillPose('shieldFront', u, true)],
  shieldSide: [2.4, (t, u) => drillPose('shieldFront', u)],
  shieldSideWalk: [1.1, (t, u) => drillPose('shieldFront', u, true)],
  shieldBack: [2.4, (t, u) => drillPose('shieldFront', u)],
  shieldBackWalk: [1.1, (t, u) => drillPose('shieldFront', u, true)],
  shieldOver: [2.4, (t, u) => drillPose('shieldOver', u)],
  shieldOverWalk: [1.1, (t, u) => drillPose('shieldOver', u, true)],
  shieldHigh: [2.4, (t, u) => drillPose('shieldHigh', u)],
  shieldRest: [2.4, (t, u) => drillPose('shieldRest', u)],
  pikeLevel: [2.4, (t, u) => drillPose('pikeLevel', u)],
  pikeLevelWalk: [1.1, (t, u) => drillPose('pikeLevel', u, true)],
  pikeUp: [2.4, (t, u) => drillPose('pikeUp', u)],
  pikeUpWalk: [1.1, (t, u) => drillPose('pikeUp', u, true)],
  pilumThrow: [0.9, (t) => pilumPose(t)],
};
/** Where the drill's shield and pike are held in each stance (figure space: +z ahead, +x his left; rot: Euler XYZ). */
export const DRILL_HOLD = {
  front: { shield: [[0.1, 1.06, 0.36], [0, 0, 0]], pike: [[-0.13, 1.2, 1.1], [Math.PI / 2, 0, 0]] },
  over: { shield: [[0, 1.93, 0.13], [-1.22, 0, 0]] },
  high: { shield: [[0.06, 1.5, 0.34], [-0.79, 0, 0]] },
  rest: { shield: [[0.31, 0.92, 0.04], [0, Math.PI / 2, 0]], pike: [[-0.19, 2.85, 0.15], [0.06, 0, 0]] },
  pikeLevel: { shield: [[0.17, 1.15, 0.24], [0, 0.2, 0]], pike: [[-0.12, 1.2, 1.1], [Math.PI / 2, 0, 0]] },
  pikeUp: { shield: [[0.17, 1.15, 0.24], [0, 0.2, 0]], pike: [[-0.19, 2.85, 0.15], [0.06, 0, 0]] },
};
/** The hold of a clip (null: none of the drill's). */
export function drillHoldOf(anim = '') {
  const a = String(anim ?? '').replace(/Walk$/, '');
  if (a === 'shieldOver') return 'over';
  if (a === 'shieldHigh') return 'high';
  if (a === 'shieldFront' || a === 'shieldSide' || a === 'shieldBack') return 'front';
  if (a === 'pikeLevel') return 'pikeLevel';
  if (a === 'pikeUp') return 'pikeUp';
  return 'rest';
}
const ACT_CLIPS = {
  // the pack back on: the pack-off the other way (lifted, swung round onto the back, the straps done up)
  packOn: [PACK_OFF_T, (t) => keyed(PACK_K, PACK_OFF_T - t)],
  // a charge pressed onto the wall in front of him at chest height, smoothed down, the detonator's lead run out
  placeCharge: [2.2, (t) => {
    const p = handsFree(stance(pose0()));
    p.sling2 = 1;
    const e = env(t, 0.1, 0.6, 1.7, 2.15);
    HANDS_FRONT(p, [0.1, 1.2, 0.52], [-0.1, 1.2 + 0.03 * sin(t * 14) * env(t, 0.7, 0.8, 1.3, 1.5), 0.54], e);
    p.head = [0.12 * e, 0, 0];
    p.spine = [0.12 * e, 0, 0];
    return p;
  }],
  // crouched in cover, the firing device in both hands: "firing, firing, firing" – and it is squeezed
  detonate: [1.8, (t) => {
    const p = handsFree(crouchLegs(pose0()));
    p.sling2 = 1;
    const e = env(t, 0.05, 0.35, 1.45, 1.8);
    const sq = t > 1.0 && t < 1.25 ? 0.035 : 0;
    HANDS_FRONT(p, [0.05, 0.92, 0.3], [-0.05, 0.92 - sq, 0.3], e);
    p.head = [0.25 - 0.3 * sm01((t - 1.0) / 0.2) * (t < 1.4 ? 1 : 0), 0, 0];
    p.spine = [0.35, 0, 0];
    return p;
  }],
  // sitting on a chair: his hands on his knees, looking about
  sitChair: [6.0, (t, u) => {
    const p = seated(pose0()), f = TAU * u;
    p.spine = [0.05, 0, 0];
    p.head = [-0.05 + 0.04 * sin(f * 2), 0.3 * sin(f) + 0.08 * sin(f * 3), 0];
    p.sling = 1;
    p.lG = p.rG = p.lH = p.rH = 0;
    return HANDS_FRONT(p, [0.16, 0.6, 0.36], [-0.16, 0.6, 0.36]);
  }],
  // asleep in bed (the city's people, src/world/life/life.js): on his back, the legs out straight, the arms by
  // his sides, the head on the pillow; breathing slowly. (Its root at the mattress, the body along its z.)
  sleep: [8.0, (t, u) => {
    const p = pose0(), f = TAU * u;
    p.hips = [-1.52, 0, 0];
    p.hipsPos = [0, -0.84, 0];
    p.spine = [0.03 * sin(f), 0, 0];
    p.head = [0.3, 0.25, 0];
    p.thighR = [0.02, 0, -0.06]; p.thighL = [0.02, 0, 0.06]; p.shinR = [0.08, 0, 0]; p.shinL = [0.06, 0, 0];
    p.footR = [0.5, 0, 0]; p.footL = [0.5, 0, 0];
    p.sling = 1; p.lG = 0; p.lH = 0; p.rG = 0; p.rH = 0;
    return p;
  }],
  // ashore from a voyage (src/world/transport/sea/ashore.js): at a tavern's table, at its bar, round a camp's fire.
  // Seated at the table eating: the left hand on the table, the right from the plate to the mouth
  eatSit: [4.0, (t, u) => {
    const p = seated(pose0()), f = TAU * u;
    p.spine = [0.16, 0, 0];
    p.head = [0.12 - 0.1 * env(t, 0.9, 1.3, 1.7, 2.1), 0.08 * sin(f), 0];
    p.sling = 1;
    p.lG = p.rG = p.lH = p.rH = 0;
    const up = env(t, 0.8, 1.35, 1.7, 2.3) + env(t, 2.9, 3.3, 3.45, 3.9) * 0.9;
    return HANDS_FRONT(p, [0.2, 0.8, 0.42], lerpA([-0.16, 0.8, 0.45], [-0.04, 1.2, 0.17], up));
  }],
  // seated with a mug: it comes up to the mouth now and then, the other hand on the table
  drinkSit: [5.0, (t, u) => {
    const p = seated(pose0());
    p.spine = [0.06, 0, 0];
    const up = env(t, 1.0, 1.6, 2.6, 3.2);
    p.head = [0.04 - 0.3 * up, 0.15 * sin(TAU * u), 0];
    p.sling = 1;
    p.lG = p.rG = p.lH = p.rH = 0;
    return HANDS_FRONT(p, [0.2, 0.8, 0.42], lerpA([-0.14, 0.86, 0.4], [-0.04, 1.22, 0.18], up));
  }],
  // seated, talking: the right hand making its point, the head to the one he talks to
  talkSit: [3.2, (t, u) => {
    const p = seated(pose0()), f = TAU * u;
    p.spine = [0.04, 0.12 * sin(f), 0];
    p.head = [-0.04, 0.35 * sin(f) + 0.1 * sin(f * 3), 0.05 * sin(f * 2)];
    p.sling = 1;
    p.lG = p.rG = p.lH = p.rH = 0;
    return HANDS_FRONT(p, [0.2, 0.8, 0.42], [-0.22 + 0.08 * sin(f * 2), 1.0 + 0.1 * sin(f * 3), 0.4 + 0.05 * cos(f * 2)]);
  }],
  // ---- the castle's feast (src/sim/feast.js): its guests, its servants and musicians, the jester's fire show
  // seated, clapping: both hands meeting in front of the chest, the head up to the show
  applaudSit: [1.2, (t, u) => {
    const p = seated(pose0()), f = TAU * u;
    p.spine = [-0.02, 0, 0];
    p.head = [-0.12, 0.08 * sin(f), 0];
    p.sling = 1;
    p.lG = p.rG = p.lH = p.rH = 0;
    const c = 0.5 + 0.5 * cos(f * 4);
    return HANDS_FRONT(p, [0.02 + 0.13 * c, 1.12, 0.34], [-0.02 - 0.13 * c, 1.12, 0.34]);
  }],
  // seated, laughing: rocking back, the head thrown back, a hand slapping the table
  laughSit: [1.8, (t, u) => {
    const p = seated(pose0()), f = TAU * u;
    p.spine = [-0.18 + 0.06 * sin(f * 3), 0, 0];
    p.head = [-0.35 + 0.08 * sin(f * 6), 0.1 * sin(f), 0];
    p.sling = 1;
    p.lG = p.rG = p.lH = p.rH = 0;
    return HANDS_FRONT(p, [0.2, 0.86 + 0.06 * Math.max(0, sin(f * 3)), 0.42], [-0.18, 0.95, 0.25]);
  }],
  // seated, flinching from a great flame: thrown back, the arms up before the face, the head turned away
  flinchSit: [1.2, (t) => {
    const p = seated(pose0());
    const e = env(t, 0, 0.12, 0.7, 1.2);
    p.spine = [-0.4 * e, 0.2 * e, 0];
    p.head = [-0.2 * e, 0.6 * e, 0];
    p.sling = 1;
    p.lG = p.rG = p.lH = p.rH = 0;
    return HANDS_FRONT(p, lerpA([0.2, 0.8, 0.42], [0.12, 1.42, 0.25], e), lerpA([-0.16, 0.8, 0.45], [-0.1, 1.38, 0.28], e));
  }],
  // the king on his throne: upright, his hands on its arms, looking out over his hall, a nod now and then
  kingSit: [7.0, (t, u) => {
    const p = seated(pose0()), f = TAU * u;
    p.spine = [-0.08, 0, 0];
    p.head = [-0.05 + 0.08 * env(t, 3, 3.4, 3.8, 4.3), 0.25 * sin(f), 0];
    p.sling = 1;
    p.lG = p.rG = p.lH = p.rH = 0;
    return HANDS_FRONT(p, [0.3, 0.72, 0.22], [-0.3, 0.72, 0.22]);
  }],
  // a servant carrying a dish in both hands at his chest, walking
  carryDish: [1.1, (t, u) => {
    const p = walkLegs(pose0(), TAU * u, 0.36), f = TAU * u;
    p.spine = [0.0, -0.06 * sin(f), 0];
    p.head = [0.06, 0, 0];
    p.sling = 1;
    p.lG = p.rG = p.lH = p.rH = 0;
    return HANDS_FRONT(p, [0.2, 1.1 + 0.01 * sin(f * 2), 0.36], [-0.2, 1.1 + 0.01 * sin(f * 2), 0.36]);
  }],
  // a servant pouring wine: leaning over the table, the jug tipped from the right hand into a cup
  pourWine: [2.6, (t) => {
    const p = handsFree(stance(pose0()));
    const e = env(t, 0.3, 0.8, 1.9, 2.4);
    p.spine = [0.25 * e, 0, 0];
    p.head = [0.3 * e, 0, 0];
    p.sling = 1;
    p.lG = p.rG = p.lH = p.rH = 0;
    return HANDS_FRONT(p, [0.18, 1.0, 0.3], lerpA([-0.18, 1.05, 0.3], [-0.06, 1.0, 0.55], e));
  }],
  // a minstrel playing the lute: its body against his belly, the left hand on its neck, the right strumming
  playLute: [1.6, (t, u) => {
    const p = handsFree(stance(pose0())), f = TAU * u;
    p.spine = [0.06, 0.15, 0];
    p.head = [0.18, 0.2 + 0.08 * sin(f), 0];
    p.hipsPos = [0.02 * sin(f), -0.02, 0];
    p.sling = 1;
    p.lG = p.rG = p.lH = p.rH = 0;
    return HANDS_FRONT(p, [0.36, 1.22, 0.3], [-0.06, 1.0 + 0.04 * sin(f * 6), 0.24]);
  }],
  // a drummer: a tabor at his waist, the stick in the right hand beating, the left steadying it
  playDrum: [0.75, (t, u) => {
    const p = handsFree(stance(pose0())), f = TAU * u;
    p.spine = [0.08, 0, 0];
    p.head = [0.1, 0.1 * sin(f), 0];
    p.sling = 1;
    p.lG = p.rG = p.lH = p.rH = 0;
    return HANDS_FRONT(p, [0.18, 1.0, 0.28], [-0.12, 1.05 + 0.14 * Math.max(0, sin(f * 2)), 0.32]);
  }],
  // the jester juggling: the hands taking turns, each catching low and throwing up past the face (a cascade)
  juggle: [1.2, (t, u) => {
    const p = handsFree(stance(pose0())), f = TAU * u;
    p.spine = [-0.04, 0, 0];
    p.head = [-0.3 + 0.05 * sin(f * 2), 0, 0];
    p.hipsPos = [0, -0.03 + 0.015 * sin(f * 2), 0];
    p.sling = 1;
    p.lG = p.rG = p.lH = p.rH = 0;
    return HANDS_FRONT(p, [0.2 + 0.06 * cos(f), 1.08 + 0.12 * Math.max(0, sin(f)), 0.32], [-0.2 - 0.06 * cos(f + Math.PI), 1.08 + 0.12 * Math.max(0, sin(f + Math.PI)), 0.32]);
  }],
  // the jester breathing fire: the torch up before the mouth, a lean back, a mouthful, then the blow:
  // forward, the head up, the torch held out under the spray
  fireBreath: [3.0, (t) => {
    const p = handsFree(stance(pose0()));
    const back = env(t, 0.2, 0.7, 1.0, 1.25), blow = env(t, 1.2, 1.35, 2.2, 2.7);
    p.spine = [-0.25 * back + 0.2 * blow, 0, 0];
    p.head = [-0.4 * back - 0.2 * blow, 0, 0];
    p.sling = 1;
    p.lG = p.rG = p.lH = p.rH = 0;
    return HANDS_FRONT(p, [0.25, 1.0, 0.2], lerpA([-0.18, 1.45, 0.3], [-0.1, 1.5, 0.55], blow));
  }],
  // spinning fire poi: both arms sweeping the chains round in circles beside him (a weave)
  poi: [1.0, (t, u) => {
    const p = handsFree(stance(pose0())), f = TAU * u;
    p.spine = [0, 0.15 * sin(f), 0];
    p.head = [-0.1, 0.2 * sin(f), 0];
    p.sling = 1;
    p.lG = p.rG = p.lH = p.rH = 0;
    return HANDS_FRONT(p, [0.32 + 0.12 * cos(f), 1.15 + 0.22 * sin(f), 0.25], [-0.32 - 0.12 * cos(f + 0.6), 1.15 + 0.22 * sin(f + 0.6), 0.25]);
  }],
  // the jester's bow: a sweep of the right arm, the cap's bells down to the floor and up again
  jesterBow: [2.4, (t) => {
    const p = handsFree(stance(pose0()));
    const e = env(t, 0.2, 0.8, 1.5, 2.2);
    p.spine = [0.8 * e, 0, 0];
    p.head = [0.2 * e, 0, 0];
    p.sling = 1;
    p.lG = p.rG = p.lH = p.rH = 0;
    return HANDS_FRONT(p, [0.35, 1.0 - 0.2 * e, -0.05], [-0.3, 1.3 - 0.4 * e, 0.45 * e + 0.1]);
  }],
  // standing at the bar: the left forearm on the counter, the mug in the right, to the mouth now and then
  drinkBar: [5.0, (t, u) => {
    const p = handsFree(stance(pose0()));
    p.spine = [0.1, 0.1, 0];
    const up = env(t, 1.2, 1.8, 2.7, 3.3);
    p.head = [0.04 - 0.3 * up, 0.1 * sin(TAU * u), 0];
    p.sling = 1;
    p.lG = p.rG = p.lH = p.rH = 0;
    return HANDS_FRONT(p, [0.16, 1.1, 0.42], lerpA([-0.16, 1.12, 0.4], [-0.04, 1.56, 0.17], up));
  }],
  // standing, talking: both hands making his point, the weight shifting
  talk: [3.0, (t, u) => {
    const p = handsFree(stance(pose0())), f = TAU * u;
    p.spine = [0.03, 0.1 * sin(f), 0];
    p.head = [-0.03, 0.25 * sin(f) + 0.08 * sin(f * 3), 0.05 * sin(f * 2)];
    p.hipsPos = [0.02 * sin(f), -0.02, 0];
    p.sling = 1;
    p.lG = p.rG = p.lH = p.rH = 0;
    return HANDS_FRONT(p, [0.22 + 0.04 * sin(f * 2 + 1), 1.12 + 0.06 * sin(f * 3), 0.32], [-0.24 + 0.07 * sin(f * 2), 1.2 + 0.1 * sin(f * 3 + 0.5), 0.36 + 0.05 * cos(f * 2)]);
  }],
  // ---- the climbing gym (sim/climbGym.js, PLAN3 DR): warming up, chalking, belaying, training, the bar
  // warming up: arms up and a side bend each way, arm circles, then a fold forward, hands to the shins
  stretch: [7.2, (t, u) => {
    const p = handsFree(stance(pose0()));
    p.sling = 1;
    p.lG = p.rG = p.lH = p.rH = 0;
    if (t < 2.6) {
      const s = sin((TAU * t) / 2.6);
      p.spine = [0, 0, 0.32 * s];
      p.head = [-0.1, 0, 0.15 * s];
      return HANDS_FRONT(p, [0.12 - 0.25 * s, 1.98 - 0.08 * Math.abs(s), 0.05], [-0.12 - 0.25 * s, 1.98 - 0.08 * Math.abs(s), 0.05]);
    }
    if (t < 4.8) {
      const a = (TAU * (t - 2.6)) / 1.1;
      p.head = [0.02, 0, 0];
      return HANDS_FRONT(p, [0.42 + 0.05 * cos(a), 1.42 + 0.32 * sin(a), 0.32 * cos(a)], [-0.42 - 0.05 * cos(a), 1.42 + 0.32 * sin(a + 0.4), 0.32 * cos(a + 0.4)]);
    }
    const e = env(t, 4.8, 5.6, 6.6, 7.2);
    p.spine = [1.05 * e, 0, 0];
    p.head = [0.2 * e, 0, 0];
    p.thighR[0] = p.thighL[0] = -0.12 * e;
    return HANDS_FRONT(p, lerpA([0.2, 0.9, 0.2], [0.14, 0.42, 0.42], e), lerpA([-0.2, 0.9, 0.2], [-0.14, 0.42, 0.42], e));
  }],
  // chalking up: both hands into the bag at the back of the waist, then rubbed together before the chest
  chalkUp: [2.2, (t, u) => {
    const p = handsFree(stance(pose0())), f = TAU * u;
    p.sling = 1;
    p.lG = p.rG = p.lH = p.rH = 0;
    const back = env(t, 0.05, 0.35, 0.9, 1.2);
    p.spine = [0.08 - 0.1 * back, 0.12 * back, 0];
    p.head = [0.15 * (1 - back), 0, 0];
    const rub = 0.05 * sin(f * 6);
    return HANDS_FRONT(p, lerpA([0.05 + rub, 1.2, 0.3], [0.08, 0.95, -0.2], back), lerpA([-0.05 - rub, 1.18, 0.31], [-0.06, 0.95, -0.2], back));
  }],
  // tying in: the rope through the harness's loops, a figure eight dressed and checked, head down
  tieIn: [5.5, (t, u) => {
    const p = handsFree(stance(pose0())), f = TAU * u;
    p.sling = 1;
    p.lG = p.rG = p.lH = p.rH = 0;
    p.spine = [0.22, 0, 0];
    p.head = [0.55, 0.05 * sin(f * 2), 0];
    const k = sin(f * 3), j = cos(f * 5);
    return HANDS_FRONT(p, [0.08 + 0.05 * k, 1.0 + 0.06 * j, 0.24], [-0.07 + 0.05 * j, 0.98 + 0.07 * k, 0.26]);
  }],
  // belaying: feet apart at the wall's foot, looking up at the climber, the guide hand up the rope,
  // the brake hand low by the hip; taking in (the brake hand pulled down and back, the guide hand sliding)
  belay: [2.6, (t, u) => {
    const p = handsFree(stance(pose0())), f = TAU * u;
    p.sling = 1;
    p.lG = p.rG = p.lH = p.rH = 0;
    p.thighR = [0.1, 0, -0.12]; p.thighL = [-0.18, 0, 0.12];
    p.spine = [-0.08, 0.06 * sin(f), 0];
    p.head = [-0.62 + 0.06 * sin(f * 2), 0.08 * sin(f), 0];
    const take = Math.max(0, sin(f));
    return HANDS_FRONT(p, [0.1, 1.38 + 0.1 * take, 0.3], [-0.2, 0.92 - 0.08 * take, 0.12 - 0.06 * take]);
  }],
  // hanging from a hangboard: arms straight up, shoulders engaged, knees bent, a little swing
  hang: [3.0, (t, u) => {
    const p = pose0(), f = TAU * u;
    p.sling = 1;
    p.lG = p.rG = p.lH = p.rH = 0;
    p.thighR = [-0.45, 0, -0.04]; p.thighL = [-0.4, 0, 0.04]; p.shinR = [1.05, 0, 0]; p.shinL = [1.0, 0, 0]; p.footR = [0.3, 0, 0]; p.footL = [0.3, 0, 0];
    p.hips = [0.04 * sin(f), 0, 0];
    p.spine = [-0.05, 0, 0];
    p.head = [-0.15, 0, 0];
    return HANDS_FRONT(p, [0.22, 1.98, 0.06], [-0.22, 1.98, 0.06]);
  }],
  // the campus board: hanging on its rungs, a hand thrown up a rung at a time, feet off, legs swinging
  campus: [2.4, (t, u) => {
    const p = pose0(), f = TAU * u;
    p.sling = 1;
    p.lG = p.rG = p.lH = p.rH = 0;
    p.thighR = [-0.6, 0, -0.05]; p.thighL = [-0.55, 0, 0.05]; p.shinR = [0.9, 0, 0]; p.shinL = [0.95, 0, 0];
    p.hips = [0.12 * sin(f * 2), 0, 0];
    p.head = [-0.3, 0, 0];
    const up = (ph) => 0.22 * Math.floor(((u + ph) % 1) * 4) / 3;
    return HANDS_FRONT(p, [0.17, 1.78 + up(0), 0.22], [-0.17, 1.78 + up(0.12), 0.22]);
  }],
  // shaking out: standing, the arms hanging, the hands shaken loose, a wince
  shakeOut: [1.6, (t, u) => {
    const p = handsFree(stance(pose0())), f = TAU * u;
    p.sling = 1;
    p.lG = p.rG = p.lH = p.rH = 0;
    p.spine = [0.08, 0, 0];
    p.head = [0.12, 0.2 * sin(f), 0];
    return HANDS_FRONT(p, [0.3, 0.78 + 0.06 * sin(f * 8), 0.08], [-0.3, 0.8 + 0.06 * sin(f * 8 + 1.3), 0.08]);
  }],
  // paying: the card held to the reader on the counter, a tap, back
  payCard: [1.6, (t) => {
    const p = handsFree(stance(pose0()));
    p.sling = 1;
    p.lG = p.rG = p.lH = p.rH = 0;
    const e = env(t, 0.1, 0.5, 1.0, 1.4);
    p.spine = [0.12 * e, 0, 0];
    p.head = [0.35 * e, 0, 0];
    return HANDS_FRONT(p, [0.22, 0.92, 0.12], lerpA([-0.18, 1.0, 0.25], [-0.1, 1.1, 0.55], e));
  }],
  // walking with a drink in the right hand before him (a cup, a glass, a bottle), the left swinging
  carryDrink: [1.1, (t, u) => {
    const p = walkLegs(pose0(), TAU * u, 0.34), f = TAU * u;
    p.spine = [0.02, -0.05 * sin(f), 0];
    p.head = [0.12, 0, 0];
    p.sling = 1;
    p.lG = p.rG = p.lH = p.rH = 0;
    return HANDS_FRONT(p, [0.24, 0.92 + 0.03 * sin(f), 0.06 + 0.12 * sin(f)], [-0.17, 1.05 + 0.01 * sin(f * 2), 0.32]);
  }],
  // the barista at his machine: grinding, tamping, the portafilter locked in, the jug of milk under the steam wand
  makeCoffee: [8.0, (t, u) => {
    const p = handsFree(stance(pose0())), f = TAU * u;
    p.sling = 1;
    p.lG = p.rG = p.lH = p.rH = 0;
    p.spine = [0.14, 0, 0];
    p.head = [0.35, 0, 0];
    if (t < 2) return HANDS_FRONT(p, [0.12, 1.08, 0.42], [-0.1, 1.12 + 0.02 * sin(f * 24), 0.45]);
    if (t < 3.2) return HANDS_FRONT(p, [0.1, 1.0, 0.38], [-0.02, 1.0 + 0.05 * Math.max(0, sin((t - 2) * 9)), 0.36]);
    if (t < 4.2) return HANDS_FRONT(p, [0.08, 1.2, 0.48], [-0.12, 1.22, 0.5]);
    return HANDS_FRONT(p, [0.16, 1.02 + 0.02 * sin(f * 9), 0.46], [-0.04, 1.05, 0.48 + 0.02 * sin(f * 7)]);
  }],
  // the keeper wiping his counter: a cloth going round under the right hand, the left on the counter
  wipeBar: [2.4, (t, u) => {
    const p = handsFree(stance(pose0())), f = TAU * u;
    p.spine = [0.16, 0.06 * sin(f), 0];
    p.head = [0.2, 0.05 * sin(f), 0];
    p.sling = 1;
    p.lG = p.rG = p.lH = p.rH = 0;
    return HANDS_FRONT(p, [0.2, 1.06, 0.42], [-0.1 + 0.14 * cos(f), 1.06, 0.48 + 0.08 * sin(f)]);
  }],
  // scraping a car's frosted glass (sim/occupants.js clearing): leaning in over it, the scraper in
  // the right hand pushed away and pulled back in short hard strokes, the left hand on the roof
  scrapeGlass: [0.9, (t, u) => {
    const p = handsFree(stance(pose0())), f = TAU * u;
    const s = sin(f);
    p.spine = [0.32, 0.08 * s, 0];
    p.head = [0.15, 0.04 * s, 0];
    p.sling = 1;
    p.lG = p.rG = p.lH = p.rH = 0;
    return HANDS_FRONT(p, [0.28, 1.28, 0.5], [-0.12 + 0.22 * s, 1.12 + 0.05 * cos(f), 0.62 + 0.06 * cos(f)]);
  }],
  // sitting on the ground by the fire, knees up, hands on them, looking into it and round
  sitGround: [6.0, (t, u) => {
    const p = pose0(), f = TAU * u;
    p.hipsPos = [0, -0.83, -0.05]; p.thighR = [-1.25, 0, -0.22]; p.thighL = [-1.25, 0, 0.22]; p.shinR = [2.15, 0, 0]; p.shinL = [2.15, 0, 0]; p.footR = [-0.55, 0, 0]; p.footL = [-0.55, 0, 0];
    p.spine = [0.22, 0, 0];
    p.head = [0.05 + 0.04 * sin(f * 2), 0.3 * sin(f), 0];
    p.sling = 1;
    p.lG = p.rG = p.lH = p.rH = 0;
    return HANDS_FRONT(p, [0.17, 0.42, 0.43], [-0.17, 0.42, 0.43]);
  }],
  // sitting on the ground eating from a bowl in the left hand, the spoon in the right
  eatGround: [3.6, (t, u) => {
    const p = pose0();
    p.hipsPos = [0, -0.83, -0.05]; p.thighR = [-1.25, 0, -0.25]; p.thighL = [-1.25, 0, 0.25]; p.shinR = [2.15, 0, 0]; p.shinL = [2.15, 0, 0]; p.footR = [-0.55, 0, 0]; p.footL = [-0.55, 0, 0];
    p.spine = [0.3, 0, 0];
    const up = env(t, 0.7, 1.2, 1.5, 2.0) + 0.9 * env(t, 2.4, 2.8, 2.95, 3.4);
    p.head = [0.25 - 0.12 * up, 0, 0];
    p.sling = 1;
    p.lG = p.rG = p.lH = p.rH = 0;
    return HANDS_FRONT(p, [0.06, 0.62, 0.36], lerpA([-0.04, 0.66, 0.38], [-0.03, 0.88, 0.2], up));
  }],
  // crouched at the fire, hands out to its warmth (and stirring the pot now and then)
  warmHands: [4.0, (t, u) => {
    const p = handsFree(crouchLegs(pose0())), f = TAU * u;
    p.sling = 1;
    p.lG = p.rG = p.lH = p.rH = 0;
    p.head = [0.1, 0.12 * sin(f), 0];
    const st = env(t, 2.0, 2.3, 3.4, 3.7);
    return HANDS_FRONT(p, [0.13 + 0.02 * sin(f * 2), 0.78, 0.55], lerpA([-0.13 - 0.02 * sin(f * 2), 0.78, 0.55], [-0.05 + 0.08 * cos(f * 4), 0.82, 0.62 + 0.06 * sin(f * 4)], st));
  }],
  // on one knee at work on the ground before him: a tent's pegs, a bedroll laid out, kindling, the fire doused
  kneelWork: [1.6, (t, u) => {
    const p = handsFree(kneelLegs(pose0())), f = TAU * u;
    p.spine = [0.45, 0, 0];
    p.head = [0.15, 0, 0];
    p.sling = 1;
    p.lG = p.rG = p.lH = p.rH = 0;
    const hit = Math.pow(Math.abs(sin(f)), 3);
    return HANDS_FRONT(p, [0.18, 0.3 + 0.04 * sin(f * 2), 0.55], [-0.12, 0.3 + 0.22 * hit, 0.58]);
  }],
  // hands bound in front (zip ties, cord): standing, his head down
  boundIdle: [3.0, (t, u) => {
    const p = handsFree(stance(pose0()));
    p.sling = 1;
    p.head = [0.18 + 0.03 * sin(TAU * u), 0.1 * sin(TAU * u), 0];
    p.chest = [0.05, 0, 0];
    return HANDS_FRONT(p, [0.025, 0.92, 0.28], [-0.025, 0.92, 0.28]);
  }],
  boundWalk: [1.2, (t, u) => {
    const p = walkLegs(pose0(), TAU * u, 0.32);
    handsFree(p);
    p.sling = 1;
    p.head = [0.15, 0, 0];
    p.spine = [0.08, 0, 0];
    return HANDS_FRONT(p, [0.025, 0.93, 0.29], [-0.025, 0.93, 0.29]);
  }],
  // hauling on a windlass's handles (a catapult's arm down: sim/catapult.js): leaning back, the hands round
  haulRope: [1.6, (t, u) => {
    const p = handsFree(stance(pose0()));
    p.sling2 = 1;
    const a = TAU * u;
    p.spine = [0.25, 0, 0];
    p.hipsPos = [0, -0.08, -0.06];
    p.thighR = [-0.35, 0, 0]; p.shinR = [0.5, 0, 0];
    p.head = [0.1, 0, 0];
    return HANDS_FRONT(p, [0.12, 1.0 + 0.12 * sin(a), 0.42 + 0.1 * Math.cos(a)], [-0.12, 1.0 + 0.12 * sin(a), 0.42 + 0.1 * Math.cos(a)]);
  }],
  // a spear thrust: drawn back at the hip, driven forward, recovered
  spearThrust: [1.0, (t) => {
    const p = stance(pose0());
    handsFree(p);
    const back = env(t, 0, 0.2, 0.3, 0.38), fwd = env(t, 0.32, 0.45, 0.55, 0.95);
    HANDS_FRONT(p, [0.08, 1.15, 0.3 + 0.35 * fwd - 0.1 * back], [-0.16, 1.05, -0.05 + 0.6 * fwd - 0.15 * back]);
    p.spine = [0.1 * fwd, -0.25 * back + 0.3 * fwd, 0];
    p.thighL = [-0.35 * fwd, 0, 0];
    p.shinL = [0.3 * fwd, 0, 0];
    return p;
  }],
  // the laser cutter held in both hands at the work, in front of his chest
  laserCut: [2.0, (t, u) => {
    const p = handsFree(stance(pose0()));
    p.sling2 = 1;
    const j = 0.006 * sin(TAU * u * 9);
    p.head = [0.18, 0, 0];
    p.spine = [0.12, 0, 0];
    return HANDS_FRONT(p, [0.09, 1.15 + j, 0.45], [-0.07, 1.1, 0.34]);
  }],
  // a bow (FEAT-216, ai/archery.js: its times and points from the bow's rig file): taken off his back into the left
  // hand (bowTake: only when it is not in his hand), then the shot (bowDraw): an arrow from the quiver at his right hip
  // onto the string as he turns side-on and raises the bow on the aim; the string hand drawn back to the anchor under
  // his jaw (the string and the limbs follow it: operator/bowRig.js), held, loosed (the hand following through) and
  // the bow lowered. The hands by their targets (figure space, the wrists), the bow arm's elbow out, the draw elbow back.
  bowTake: [bowTimes().take, (t) => bowTakePose(t)],
  bowDraw: [bowTimes().shot, (t) => bowDrawPose(t)],
  // (and put back on his back when he is done with it: bowStow, the take backwards; operator/bowRig.js plays it, WP-ARMS2)
  bowStow: [bowTimes().stow, (t) => bowStowPose(t)],
  // a ninja's blowpipe (FEAT-239, ai/blowpipe.js): off his back into both hands (blowTake: only when not in his hands),
  // then the shot (blowShot): up to the lips, level on the aim, a breath in, the puff (the dart off the muzzle), lowered
  blowTake: [pipeTimes().take, (t) => blowTakePose(t)],
  blowShot: [pipeTimes().shot, (t) => blowShotPose(t)],
  // spanning the crossbow by hand (FEAT-249, ai/crossbow.js SPAN: its rig file's span.*): set down nose first with the
  // stirrup over the toes of his front foot, bent over it, the string drawn up to the latch with both hands; or braced at his right
  // hip, the string drawn back by a goat's-foot lever; a bolt from the quiver laid in the groove; the crossbow lifted back
  // into his hand (operator/crossbowRig.js holds the clip at the time since his shot; the string follows his hands)
  xbowSpanStirrup: [spanTimes().clip, (t) => xbowSpanPose(t, 'stirrup')],
  xbowSpanLever: [spanTimes().clip, (t) => xbowSpanPose(t, 'lever')],
  ...DRILL_CLIPS,
};
const GEAR_CLIPS = {
  dropWeapon: [0.8, (t) => dropWeaponPose(t)],
  pickupOne: [1.0, (t) => pickupOnePose(t)],
  dropPack: [PACK_OFF_T, (t) => keyed(PACK_K, t)],
  ...ACT_CLIPS,
};
/* ---------- cloth in his way (sim/clothCut.js; PLAN3 EX): a curtain drawn aside, a way cut through canvas ---------- */
/** The clips' lengths (s): sim/clothCut.js CLOTH_ACT keeps time with them (the hand's sweep, the blade's way down). */
export const CLOTH_CLIPS = { curtainAside: 1.25, clothSlash: 1.25 };
/**
 * Walking through a curtain: the left hand out ahead at shoulder height, into the cloth, swept out to
 * his left with the forearm upright behind it (the cloth gathered on it), held there as he steps
 * through, and let go behind him; his chest turned a little after the hand, his eyes on the gap.
 */
function curtainAsidePose(t) {
  const D = CLOTH_CLIPS.curtainAside;
  const f = (TAU * t) / 1.1;
  // (FEAT-456 WP-SKILLDOOR: standing while the hand draws it aside, then the step through, as far as the clip's travel
  // carries him (src/files/rules/clipObjects.json); it walked on the spot the whole clip, so in the Rig he walked
  // while he drew it, and in the world he walked into it at the walk's pace)
  const p = travelLegs(pose0(), 'curtainAside', t);
  const out = env(t, 0, 0.18, D - 0.3, D), sw = sm01((t - 0.18) / 0.62);
  p.spine = [0.06, -0.06 * sin(f) + 0.1 * sw * out, 0];
  p.chest = [0.03, 0.16 * sw * out, 0];
  p.head = [-0.05, -0.14 * sw * out, 0];
  // (the left hand off the weapon and into the cloth: out ahead, then out to his left)
  p.lG = 1 - out;
  p.lH = 0.3 * out;
  p.lW = out;
  p.lTW = lerpA([0.08, 1.38, 0.58], [0.68, 1.4, 0.28], sw);
  p.lPole = [1, -0.9, 0.1];
  p.wOff = [0, -0.008 * sin(2 * f), 0];
  return p;
}
/**
 * Cutting a way through a tent's wall: the knife (or the sword's point) driven in above his head,
 * drawn down through the canvas to the ground as he drops into his knees and bends after it, the
 * free hand on the cloth beside the cut; up again to step through.
 */
function clothSlashPose(t) {
  const D = CLOTH_CLIPS.clothSlash;
  const p = knifeStance(pose0());
  const up = env(t, 0, 0.22, 0.3, 0.42), go = sm01((t - 0.32) / 0.46) * (1 - sm01((t - 0.86) / (D - 0.86)));
  const hi = [-0.08, 1.9, 0.5], lo = [-0.08, 0.42, 0.52];
  p.rW = Math.max(up, sm01((t - 0.2) / 0.12) * (1 - sm01((t - 0.9) / (D - 0.9))));
  p.rTW = lerpA(hi, lo, sm01((t - 0.32) / 0.46));
  p.kDir = [0, 0.15 - 0.35 * go, 1];
  p.kEdge = [0, -1, 0.15];
  p.rPole = [-1, -0.4, -0.3];
  // (the free hand on the canvas beside the cut, holding it taut)
  p.lW = Math.max(up, go);
  p.lTW = [0.2, 1.45 - 0.45 * go, 0.5];
  p.spine = [0.12 + 0.55 * go - 0.08 * up, 0.05, 0];
  p.chest = [0.05 + 0.2 * go, 0.04, 0];
  p.head = [-0.1 + 0.25 * up - 0.3 * go, 0, 0];
  p.hipsPos = [0, -0.1 - 0.3 * go, 0.03 + 0.05 * go];
  p.thighL[0] -= 0.55 * go; p.shinL[0] += 0.9 * go; p.footL[0] -= 0.3 * go;
  p.thighR[0] -= 0.25 * go; p.shinR[0] += 0.8 * go; p.footR[0] -= 0.4 * go;
  return p;
}
const CLOTH_ACT_CLIPS = {
  curtainAside: [CLOTH_CLIPS.curtainAside, (t) => curtainAsidePose(t)],
  clothSlash: [CLOTH_CLIPS.clothSlash, (t) => clothSlashPose(t)],
};
const CLOTH_LABELS = { curtainAside: 'Curtain: draw it aside, step through', clothSlash: 'Cut a way through canvas' };

/* ---------- doors opened and walked through (FEAT-456 WP-SKILLDOOR; sim/doorWalk.js, src/files/rules/clipObjects.json) ---------- */
/** A clip's length (s): its tracks' last key. */
const objectClipLength = (name) => clipLength(name) || 1;
/** The path walked by t along the clip's travel (m): his strides keep pace with it, so the feet do not slide. */
function travelled(K, t) {
  let s = 0, a = travelAt(K, 0);
  const n = Math.max(2, Math.ceil(t / 0.05));
  for (let i = 1; i <= n; i++) {
    const b = travelAt(K, (t * i) / n);
    s += Math.hypot(b[0] - a[0], b[1] - a[1]) * (b[1] < a[1] - 1e-6 ? -1 : 1);
    a = b;
  }
  return s;
}
/**
 * His legs as the clip carries him (its travel, clipObjects.json): standing where it holds him, walking where it moves
 * him, as fast as it does (the stride by the path walked, backwards for a step back); stance and walk blended by speed.
 */
function travelLegs(p, name, t) {
  const C = clipObjectOf(name);
  const L = objectClipLength(name);
  const a = travelAt(C?.travel, Math.max(0, t - 0.04)), b = travelAt(C?.travel, Math.min(L, t + 0.04));
  const v = Math.hypot(b[0] - a[0], b[1] - a[1]) / Math.max(1e-3, Math.min(L, t + 0.04) - Math.max(0, t - 0.04));
  const k = sm01(v / 0.55);
  const S = stance(pose0()), W = walkLegs(pose0(), (TAU * travelled(C?.travel, t)) / 1.4, 0.34);
  for (const q of ['hipsPos', 'hips', 'thighR', 'shinR', 'footR', 'thighL', 'shinL', 'footL']) p[q] = lerpA(S[q], W[q], k);
  return p;
}
/**
 * A door's clip (doorPush, doorPull, doorSlideL/R, doorCloseR, doorSlideCloseR/L): his legs as the clip carries him,
 * the hand on its side on the door's handle where the handle is (sim/clipObjects.js handTarget: the leaf's swing or
 * slide keyed in the clip, the arm's reach kept), the other arm at his side swinging with the walk; his chest and eyes
 * after the hand, turned back over his shoulder for a door closed behind him.
 */
function doorPose(name, t) {
  const p = travelLegs(pose0(), name, t);
  // (each hand on its grip: one, or a double door's two, WP-DOORS2; the first leads the chest)
  const HS = handTargets(name, t);
  const H = HS[0] ?? null;
  const s = H?.s ?? 'R', sg = s === 'L' ? 1 : -1;
  const w = H?.w ?? 0;
  const f = (TAU * travelled(clipObjectOf(name)?.travel, t)) / 1.4;
  p.sling = 1; p.lG = 0; p.rG = 0; p.lH = 0; p.rH = 0; p.lW = 1; p.rW = 1;
  const rest = (q) => [q === 'L' ? 0.23 : -0.23, 0.93, 0.03 + (q === 'L' ? -1 : 1) * 0.1 * sin(f)];
  // (the pose's wrist targets are lTW / rTW: WP-SKILLDOOR wrote LTW / RTW, so the hand never went to the handle)
  p.lTW = rest('L');
  p.rTW = rest('R');
  for (const h of HS) p[h.s === 'L' ? 'lTW' : 'rTW'] = lerpA(rest(h.s), h.p, h.w);
  p.lPole = [1, -0.6, -0.5];
  p.rPole = [-1, -0.6, -0.5];
  // (behind him: the chest turned back over the hand's shoulder, the head further; else a little towards it, leant in)
  const back = H ? H.p[2] < -0.05 : false;
  const turn = back ? 0.75 * w : HS.length > 1 ? 0 : 0.18 * w * Math.sign(H?.p[0] ?? 0);
  p.spine = [0.05 + (back ? 0 : 0.08 * w), 0.4 * turn * (back ? sg : 1), 0];
  p.chest = [0.02, 0.6 * turn * (back ? sg : 1), 0];
  p.head = [-0.06, 0.5 * turn * (back ? sg : 1), 0];
  return p;
}
// (WP-DOORS2: a pulled door shut behind him from the far side; a double door's both leaves pushed or pulled)
const DOOR_CLIP_NAMES = ['doorPush', 'doorPull', 'doorSlideL', 'doorSlideR', 'doorCloseR', 'doorSlideCloseR', 'doorSlideCloseL', 'doorCloseL', 'doorPushDouble', 'doorPullDouble'].filter((n) => clipObjectOf(n));
/** The door clips' lengths (s): sim/doorWalk.js keeps time with them. */
export const DOOR_CLIPS = Object.fromEntries(DOOR_CLIP_NAMES.map((n) => [n, objectClipLength(n)]));
const DOOR_ACT_CLIPS = Object.fromEntries(DOOR_CLIP_NAMES.map((n) => [n, [DOOR_CLIPS[n], (t) => doorPose(n, t)]]));
const DOOR_LABELS = Object.fromEntries(DOOR_CLIP_NAMES.map((n) => [n, clipObjectOf(n).label]));

/* ---------- a phone call and a text (FEAT-458 WP-PHONECALL; sim/phoneCalls.js, src/files/rules/phoneCalls.json) ---------- */
/**
 * A phone clip (phoneTake, phoneToEar, phoneCall, phoneFromEar, phoneText, phoneStow): standing, the right hand on the
 * phone's place of the rules (its grip there, the hand turned to the phone's way: kW, the knife's turn, as the phone is
 * held in the grip's frame: operator/phoneHold.js), the elbow by the place's pole (up and out at the ear), the head and
 * spine as the place has them; the left hand at his side, or on the phone (the text), or, on the call, making its point
 * (gesture: swinging before him, the head nodding, the weight shifting); writing, the head bobbing a little.
 */
function phonePose(name, t, u) {
  const p = stance(pose0());
  const Q = phonePlaceAt(name, t);
  const R = PHONE_RULES;
  p.sling = 1; p.lG = 0; p.rG = 0; p.lH = 0; p.rH = 0; p.lW = 1; p.rW = 1;
  p.rTW = Q.at.slice();
  p.rPole = Q.pole.slice();
  if (Q.dir && Q.kW > 0) {
    p.kW = Q.kW;
    p.kDir = Q.dir.slice();
    p.kEdge = Q.edge.slice();
  }
  p.lTW = lerpA(R.rest.L, Q.left, Q.leftW);
  p.lPole = Q.poleL.slice();
  p.head = Q.head.slice();
  p.spine = [Q.spine, 0, 0];
  p.chest = [Q.spine * 0.5, 0, 0];
  const len = objectClipLength(name);
  if (name === 'phoneCall') {
    // (loops: whole cycles of the gesture over the clip, so its end meets its start)
    const G = R.gesture, g = TAU * u * Math.max(1, Math.round(len / G.period));
    p.lTW = [G.at[0] + G.amp[0] * sin(g), G.at[1] + G.amp[1] * sin(2 * g + 0.5), G.at[2] + G.amp[2] * cos(g)];
    p.lPole = [1, -0.7, 0.1];
    p.head[0] += G.nod * sin(2 * g);
    p.head[1] += G.nod * sin(g);
    p.hipsPos = [p.hipsPos[0] + G.sway * sin(g), p.hipsPos[1], p.hipsPos[2]];
  } else if (name === 'phoneText') {
    const T = R.type, g = TAU * u * Math.max(1, Math.round(len / T.period));
    p.head[0] += T.bob * sin(g);
  }
  return p;
}
/** A phone clip's pose at t s (its loop's u from t: the tests', the tools'). */
export const phoneClipPose = (name, t) => phonePose(name, t, (t / (objectClipLength(name) || 1)) % 1);
const PHONE_CLIP_NAMES = PHONE_CLIPS.filter((n) => clipObjectOf(n)?.object?.type === 'phone');
/** The phone clips' lengths (s): sim/phoneCalls.js keeps time with them. */
export const PHONE_CLIP_LENGTHS = Object.fromEntries(PHONE_CLIP_NAMES.map((n) => [n, objectClipLength(n)]));
const PHONE_ACT_CLIPS = Object.fromEntries(PHONE_CLIP_NAMES.map((n) => [n, [PHONE_CLIP_LENGTHS[n], (t, u) => phonePose(n, t, u)]]));
const PHONE_LABELS = Object.fromEntries(PHONE_CLIP_NAMES.map((n) => [n, clipObjectOf(n).label]));
/** The phone's one-shots (the take, to and from the ear, the stow); the call and the text loop. */
const PHONE_ONCE = Object.fromEntries(PHONE_CLIP_NAMES.filter((n) => !PHONE_LOOPS[n]).map((n) => [n, 1]));

/* ---------- rescue gear (FEAT-467, WP-RESCUEGEAR): the stretcher's two-man carry, the hurt on it, the fire hose ---------- */
/**
 * The paramedics' stretcher (world/life/ambulance.js) and the fire crew's hose (world/life/fireCrew.js), keyed from
 * src/files/rules/rescueGear.json (sim/rescueGear.js RESCUE: carry, hose, clips). The carry's two ends: the head man leads,
 * his hands at his sides a little behind him on the head handles (carry.headGrip), the foot man follows, his hands
 * before him (carry.footGrip); both walk the carry's stride (clips.gait). Lifting it (stretcherLiftHead / Foot,
 * carry.lift s) from a squat at the handles set down (clips.liftLow) to the carry; lowering it the same backwards
 * (carry.lower s). The hurt lifted across onto it (stretcherTransfer, kneeling on his other side; the hurt's half
 * liftedOnto: his root slid across by the code, his hips raised onto the canvas with a little arc); lying on it set down
 * (onStretcherLow), raised with it (stretcherRaised), carried (onStretcher). The hose: coupled at the hydrant crouching
 * (coupleHose, hose.couple s), walked to the fire with the nozzle (hoseAdvance), played braced (hoseNozzle; his backup
 * hoseBackup).
 */
const RG = RESCUE.clips, RCA = RESCUE.carry;
/** A left-hand point's mirror for the right hand. */
const mirX = (v) => [-v[0], v[1], v[2]];
/** Arrays eased between keys [[t, value...]] (smoothstep), held past the ends. */
function keyArr(K, t) {
  let i = 0;
  while (i < K.length - 2 && t > K[i + 1][0]) i++;
  const a = K[i], b = K[i + 1];
  const u = sm01((t - a[0]) / Math.max(1e-6, b[0] - a[0]));
  return a.slice(1).map((v, j) => (Array.isArray(v) ? v.map((x, k) => x + (b[j + 1][k] - x) * u) : v + (b[j + 1] - v) * u));
}
/** Both hands on the stretcher's handles at grip (the left; the right its mirror), the elbows by where the grip is. */
function stretcherArms(p, grip, behind) {
  return freeHands(p, grip.slice(), mirX(grip), behind ? [1, -0.3, -0.6] : [1, -0.6, -0.5], behind ? [-1, -0.3, -0.6] : [-1, -0.6, -0.5]);
}
function stretcherWalk(u, grip, behind) {
  const f = TAU * u;
  const p = walkLegs(pose0(), f, RG.gait.amp);
  p.hipsPos[1] -= 0.03;
  p.spine = [behind ? 0.04 : 0.1, 0.02 * sin(f), 0];
  p.head = [behind ? -0.04 : -0.1, 0, 0];
  stretcherArms(p, grip, behind);
  // (the load sways the grips a little with the stride)
  p.lTW[1] += 0.008 * sin(2 * f);
  p.rTW[1] += 0.008 * sin(2 * f);
  return p;
}
/** Squatting at the handles (e: 0 standing .. 1 down), the grips at height y. */
function stretcherSquat(e, grip, behind) {
  const p = pose0();
  const c = crouchLegs(pose0());
  for (const k of ['hipsPos', 'thighR', 'thighL', 'shinR', 'shinL', 'footR', 'footL']) p[k] = c[k].map((v) => v * e);
  const g = [grip[0], grip[1] + (RG.liftLow - grip[1]) * e, grip[2] + (behind ? 0 : 0.12 * e)];
  p.spine = [(behind ? 0.12 : 0.55) * e, 0, 0];
  p.head = [(behind ? -0.05 : -0.3) * e, 0, 0];
  return stretcherArms(p, g, behind);
}
/** Lifting at the head end or the foot end: from the squat at the handles to the carry, at t of the lift. */
function stretcherLift(t, behind) {
  const grip = behind ? RCA.headGrip : RCA.footGrip;
  const L = RCA.lift;
  return keyed([[0, stretcherSquat(1, grip, behind)], [0.3 * L, stretcherSquat(1, grip, behind)], [L, stretcherSquat(0, grip, behind)]], t);
}
/** The hurt on his back, flat, his arms by his sides, his hips raised h m off the ground's lying (onto the canvas). */
function stretcherLying(h, f = 0) {
  const p = lying(pose0());
  p.thighR = [0.05, 0, -0.06]; p.thighL = [0.05, 0, 0.06]; p.shinR = [0.12, 0, 0]; p.shinL = [0.12, 0, 0]; p.footR = [0.6, 0, 0]; p.footL = [0.6, 0, 0];
  p.head = [0.3, 0, 0];
  p.hipsPos = [0, RG.lying + h + 0.004 * sin(f), 0];
  return p;
}
const bedLowY = () => RESCUE.stretcher.legH + RESCUE.stretcher.bed.t;
const bedHighY = () => RCA.handY - RCA.drop;
/** Braced to the hose's push: the left foot ahead, the knees given, leaning into it. */
function hoseBrace(p) {
  p.thighL = [-0.35, 0, 0.1]; p.shinL = [0.35, 0, 0]; p.footL = [0, 0, 0];
  p.thighR = [0.25, 0, -0.1]; p.shinR = [0.2, 0, 0]; p.footR = [-0.2, 0, 0];
  p.hipsPos = [0, -0.08, 0];
  p.spine = [0.18, 0, 0]; p.head = [-0.1, 0, 0];
  return p;
}
const RESCUE_CLIPS = {
  stretcherHead: [RG.gait.cycle, (t, u) => stretcherWalk(u, RCA.headGrip, true)],
  stretcherFoot: [RG.gait.cycle, (t, u) => stretcherWalk(u, RCA.footGrip, false)],
  stretcherLiftHead: [RCA.lift, (t) => stretcherLift(t, true)],
  stretcherLiftFoot: [RCA.lift, (t) => stretcherLift(t, false)],
  stretcherLowerHead: [RCA.lower, (t) => stretcherLift(RCA.lift * (1 - t / RCA.lower), true)],
  stretcherLowerFoot: [RCA.lower, (t) => stretcherLift(RCA.lift * (1 - t / RCA.lower), false)],
  // kneeling on the hurt's other side: hands under him, lifted, across onto the canvas beyond, back
  stretcherTransfer: [RCA.transfer, (t) => {
    const p = droneKneel(pose0(), 1);
    p.wRot = [0, 0, 0]; p.wOff = [0, 0, 0];
    const [hand, lean] = keyArr(RG.transfer, t);
    freeHands(p, hand, mirX(hand), [1, -0.6, -0.4], [-1, -0.6, -0.4]);
    p.spine = [lean, 0, 0]; p.chest = [lean * 0.3, 0, 0]; p.head = [-lean * 0.5, 0, 0];
    return p;
  }],
  liftedOnto: [RCA.transfer, (t) => {
    const [s0, s1] = RG.slide;
    const e = sm01((t / RCA.transfer - s0) / (s1 - s0));
    return stretcherLying(bedLowY() * e + RG.arc * sin(Math.PI * e));
  }],
  onStretcherLow: [4, (t, u) => stretcherLying(bedLowY(), TAU * u)],
  stretcherRaised: [RCA.lift, (t) => stretcherLying(bedLowY() + (bedHighY() - bedLowY()) * sm01((t / RCA.lift - 0.3) / 0.7))],
  onStretcher: [4, (t, u) => stretcherLying(bedHighY(), TAU * u)],
  // at the hydrant's outlet, crouched: the coupling twisted home, then the valve
  coupleHose: [RESCUE.hose.couple, (t, u) => {
    const C = RG.couple, L = RESCUE.hose.couple;
    const p = stretcherSquat(C.kneel, [0.25, 0.97, 0.07], false);
    const g = env(t, 0, 0.6, L - 0.6, L);
    const a = TAU * C.turns * u;
    const hand = [C.hands[0] + C.twist * cos(a), C.hands[1] + C.twist * sin(a), C.hands[2]];
    const rest = [0.25, 0.97, 0.07];
    freeHands(p, rest.map((v, i) => v + (hand[i] - v) * g), mirX(rest).map((v, i) => v + (mirX(hand)[i] - v) * g), [1, -0.6, -0.5], [-1, -0.6, -0.5]);
    p.spine = [0.45 * g + 0.1, 0, 0]; p.head = [-0.2 * g, 0, 0];
    return p;
  }],
  hoseAdvance: [RG.gait.cycle, (t, u) => {
    const p = walkLegs(pose0(), TAU * u, 0.24);
    p.spine = [0.12, 0, 0];
    return freeHands(p, RG.advance.left.slice(), RG.advance.right.slice());
  }],
  hoseNozzle: [RG.nozzle.period, (t, u) => {
    const p = hoseBrace(pose0());
    const s = RG.nozzle.sweep * sin(TAU * u);
    return freeHands(p, [RG.nozzle.left[0] + s, RG.nozzle.left[1], RG.nozzle.left[2]], [RG.nozzle.right[0] + s * 0.6, RG.nozzle.right[1], RG.nozzle.right[2]]);
  }],
  hoseBackup: [RG.nozzle.period, (t, u) => {
    const p = hoseBrace(pose0());
    p.spine = [0.22, 0, 0];
    return freeHands(p, RG.backup.left.slice(), RG.backup.right.slice());
  }],
};
/** The rescue clips (they place the hands themselves: no weapon), its one-shots, the walked ones' speeds, their names. */
export const RESCUE_CLIP_NAMES = Object.keys(RESCUE_CLIPS);
const RESCUE_ONCE = { stretcherLiftHead: 1, stretcherLiftFoot: 1, stretcherLowerHead: 1, stretcherLowerFoot: 1, stretcherTransfer: 1, liftedOnto: 1, stretcherRaised: 1, coupleHose: 1 };
const RESCUE_LABELS = {
  stretcherHead: 'Stretcher: head end (leads)', stretcherFoot: 'Stretcher: foot end (follows)', stretcherLiftHead: 'Stretcher: lift (head end)', stretcherLiftFoot: 'Stretcher: lift (foot end)',
  stretcherLowerHead: 'Stretcher: put down (head end)', stretcherLowerFoot: 'Stretcher: put down (foot end)', stretcherTransfer: 'Stretcher: lift the hurt onto it (kneeling)', liftedOnto: 'Lifted onto the stretcher (the hurt)',
  onStretcherLow: 'On the stretcher, set down (the hurt)', stretcherRaised: 'Raised on the stretcher (the hurt)', onStretcher: 'On the stretcher, carried (the hurt)',
  coupleHose: 'Couple a hose (at the hydrant)', hoseAdvance: 'Walk the hose to the fire', hoseNozzle: 'Hose: the nozzle on the fire', hoseBackup: 'Hose: backing up the nozzle',
};

/* ---------- peeking (ai/peek.js) and the hand torch (ai/flashlight.js) ---------- */
/**
 * Over a low wall: from the crouch he rises just enough for his eyes to clear the top (the legs
 * straighten, the rifle up at the shoulder over it), looks left and right, and drops back.
 */
function peekWallPose(t) {
  const D = PEEK_CLIPS.peekWall;
  const r = env(t, 0.12, 0.55, D - 0.75, D - 0.2);
  const c = crouchLegs(pose0());
  const p = pose0();
  for (const k of ['hipsPos', 'thighR', 'thighL', 'shinR', 'shinL', 'footR', 'footL']) p[k] = c[k].map((v) => v * (1 - 0.85 * r));
  p.spine = [0.25 - 0.13 * r, 0, 0];
  p.head = [-0.18 + 0.08 * r, 0, 0];
  aimUpper(p, 1);
  // the look: a sweep left and right while up
  const sweep = Math.sin(((t - 0.55) / Math.max(0.5, D - 1.3)) * TAU) * r;
  p.chest[1] += 0.18 * sweep; p.head[1] += 0.12 * sweep;
  return p;
}
/**
 * Round a corner: from the aim stance he leans out (the weight onto the leg on that side, the
 * spine and chest rolled over it, the head kept level), looks, and comes back. side: 1 right, -1
 * left. A right-handed shooter leans out right more naturally; to the left he leans further (the
 * rifle stays at his right shoulder, his head over it).
 */
function leanPose(t, side) {
  const D = PEEK_CLIPS.leanRight;
  const e = env(t, 0.1, 0.42, D - 0.6, D - 0.12);
  const k = side > 0 ? 0.85 : 1.15;
  const p = stance(pose0());
  aimUpper(p, 1);
  p.hipsPos[0] += -side * 0.07 * e * k;
  p.hips[2] += side * 0.05 * e;
  p.spine[2] += side * 0.16 * e * k; p.chest[2] += side * 0.2 * e * k;
  p.neck[2] -= side * 0.08 * e; p.head[2] -= side * 0.14 * e * k;
  // the leg on that side takes the weight, the other trails
  if (side > 0) {
    p.thighR = [0.05, 0, -0.05 - 0.1 * e]; p.thighL = [-0.12, 0, 0.05 + 0.16 * e]; p.shinL[0] += 0.08 * e;
  } else {
    p.thighL = [0.05, 0, 0.05 + 0.1 * e]; p.thighR = [0.12, 0, -0.05 - 0.16 * e]; p.shinR[0] += 0.08 * e;
  }
  return p;
}
/**
 * Slicing the pie: side steps round the corner in an arc, the muzzle on each new slice (the upper
 * body turns a little further each step), then back. side: 1 right, -1 left.
 */
function slicePose(t, side) {
  const D = PEEK_CLIPS.sliceRight;
  const u = t / D;
  const p = walkLegs(pose0(), TAU * 3 * u, 0.18);
  p.hipsPos[1] -= 0.08; p.thighR[0] -= 0.18; p.thighL[0] -= 0.18; p.shinR[0] += 0.3; p.shinL[0] += 0.3;
  // the steps go sideways: the legs swing out and in
  p.thighR[2] += 0.1 * Math.sin(TAU * 3 * u); p.thighL[2] += 0.1 * Math.sin(TAU * 3 * u);
  aimUpper(p, 1);
  const arc = env(t, 0, D * 0.15, D * 0.65, D) * 0.45;
  p.spine[1] += -side * arc * 0.4; p.chest[1] += -side * arc * 0.6;
  p.spine[2] += side * 0.06 * arc;
  return p;
}
/**
 * The hand torch from the pouch on the left of the belt (or back into it): the free left hand
 * down to it and up to the front (the torch then held where the figure's torch hold puts it).
 */
const TORCH_POUCH = [0.2, 0.93, 0.1];
const TORCH_HOLD = [0.2, 1.3, 0.38];
function torchPose(t, draw) {
  const D = draw ? TORCH_T.draw : TORCH_T.stow;
  const u = draw ? t / D : 1 - t / D;
  const p = stance(pose0());
  const reach = env(u, 0, 0.1, 0.55, 1.0);
  // (the hand off the weapon at the start of the draw; back on it at the end of the stow)
  p.lG = 1 - sm01(u / 0.2);
  p.lH = 0; p.lPole = [1, -0.7, -0.3];
  p.lT = u < 0.5 ? lerpA(FREE_L, TORCH_POUCH, sm01(u / 0.5)) : lerpA(TORCH_POUCH, TORCH_HOLD, sm01((u - 0.5) / 0.5));
  p.head = [0.25 * reach * (u < 0.6 ? 1 : 0), 0.2 * reach * (u < 0.6 ? 1 : 0), 0];
  return p;
}
const PEEK_TORCH_CLIPS = {
  peekWall: [PEEK_CLIPS.peekWall, (t) => peekWallPose(t)],
  leanLeft: [PEEK_CLIPS.leanLeft, (t) => leanPose(t, -1)],
  leanRight: [PEEK_CLIPS.leanRight, (t) => leanPose(t, 1)],
  sliceLeft: [PEEK_CLIPS.sliceLeft, (t) => slicePose(t, -1)],
  sliceRight: [PEEK_CLIPS.sliceRight, (t) => slicePose(t, 1)],
  drawTorch: [TORCH_T.draw, (t) => torchPose(t, true)],
  stowTorch: [TORCH_T.stow, (t) => torchPose(t, false)],
};
/** The peek clips (one-shots, played at the pace the AI exposes him: ai/peek.js) and the torch's. */
export const PEEK = Object.fromEntries(Object.keys(PEEK_CLIPS).map((k) => [k, 1]));
export const TORCH_CLIPS = { drawTorch: 1, stowTorch: 1 };
const PEEK_TORCH_LABELS = { ...PEEK_LABELS, drawTorch: 'Torch: draw from the belt', stowTorch: 'Torch: back on the belt' };
const GEAR_LABELS = { dropWeapon: 'Drop weapon', pickupOne: 'Pick up (one hand)', dropPack: 'Pack off (unstrap, lower)', rollPickup: 'Roll pick-up', packOn: 'Pack back on', placeCharge: 'Place a charge (C4)', detonate: 'Fire the charge', sitChair: 'Sit (a chair)', sleep: 'Asleep (in bed)', boundIdle: 'Hands bound', boundWalk: 'Hands bound: walk', spearThrust: 'Spear thrust', laserCut: 'Laser cutter', bowTake: 'Bow: off his back into the hand', bowDraw: 'Bow: nock, draw, loose', bowStow: 'Bow: back onto his back', blowTake: 'Blowpipe: off his back into the hands', blowShot: 'Blowpipe: to the lips, a breath, the puff', xbowSpanStirrup: 'Crossbow: spanned in the stirrup, a bolt laid', xbowSpanLever: 'Crossbow: spanned with a goat\'s-foot lever, a bolt laid', haulRope: 'Haul a windlass' };

/** The idle clip's numbers (human.rig.json tuning, group idle: period s, chest, spine, headPitch, headYaw rad, hips m). */
export const IDLE = tuned('human#human', { period: 4.2, chest: 0.018, spine: 0.006, headPitch: 0.01, headYaw: 0.015, hips: 0.004 }, { group: 'idle' });

const CLIPS = {
  // (at rest: a breath, the head nearly still; its numbers human.rig.json's tuning, group idle: FEAT-254, the head had
  // turned 0.16 rad to and fro every 2.4 s)
  idle: [IDLE.period, (t, u) => {
    const p = pose0(), f = TAU * u;
    p.chest = [IDLE.chest * sin(f), 0, 0]; p.spine = [IDLE.spine * sin(f), 0, 0]; p.head = [IDLE.headPitch * sin(f), IDLE.headYaw * sin(f + 0.9), 0]; p.wOff = [0, IDLE.hips * sin(f), 0];
    return p;
  }],
  walk: [1.1, (t, u) => {
    const p = walkLegs(pose0(), TAU * u, 0.42), f = TAU * u;
    p.spine = [0.05, -0.1 * sin(f), 0]; p.chest = [0.02, -0.03 * sin(f), 0]; p.head = [-0.04, 0.03 * sin(f), 0];
    p.wOff = [0, -0.01 * sin(2 * f), 0]; p.wRot = [0, 0, 0.02 * sin(f)];
    return p;
  }],
  run: [0.66, (t, u) => {
    const p = pose0(), f = TAU * u, s = sin(f);
    for (const [k, o] of [['R', 0], ['L', Math.PI]]) {
      const g = f + o;
      p['thigh' + k] = [-0.18 - 0.72 * sin(g), 0, 0];
      p['shin' + k] = [0.3 + 1.15 * Math.pow(mx0(-cos(g - GAIT.runKnee)), 1.2), 0, 0];
      p['foot' + k] = [-0.45 * (p['thigh' + k][0] + p['shin' + k][0]), 0, 0];
    }
    p.hipsPos = [0, -0.05 + 0.045 * Math.abs(cos(f)), 0]; p.hips = [0.05, 0.12 * s, 0]; p.spine = [0.2, -0.15 * s, 0]; p.chest = [0.08, -0.06 * s, 0]; p.head = [-0.22, 0.06 * s, 0];
    // the left arm pumps free; the rifle swings in the right hand against it
    p.lG = 0; p.lH = 0; p.lT = [0.25, 1.14 + 0.1 * mx0(s) + 0.04 * mx0(-s), 0.04 + 0.25 * s]; p.lPole = [1, -0.2, -1];
    p.wOff = [0, 0.03 - 0.035 * s, 0.02 - 0.05 * s]; p.wRot = [-0.12 * s, 0.06 * s, 0.06];
    return p;
  }],
  crouch: [2.2, (t, u) => {
    const p = crouchLegs(pose0()), f = TAU * u;
    p.chest = [0.03 * sin(f), 0, 0]; p.head[1] = 0.2 * sin(f); p.wOff = [0, 0.005 * sin(f), 0];
    return p;
  }],
  aim: [2.4, (t, u) => {
    const p = stance(pose0()), f = TAU * u;
    aimUpper(p, 1); p.wOff = [0.004 * sin(f), 0.004 * sin(2 * f), 0]; p.chest[0] += 0.015 * sin(f);
    return p;
  }],

  crouchAim: [2.2, (t, u) => {
    const p = crouchLegs(pose0()), f = TAU * u;
    p.spine[0] = 0.12; p.head[0] = -0.1; aimUpper(p, 1); p.wOff = [0.003 * sin(f), 0.003 * sin(2 * f), 0];
    return p;
  }],

  aimWalk: [1.2, (t, u) => {
    const p = walkLegs(pose0(), TAU * u, 0.32), f = TAU * u;
    p.hipsPos[1] -= 0.06; p.thighR[0] -= 0.15; p.thighL[0] -= 0.15; p.shinR[0] += 0.25; p.shinL[0] += 0.25;
    aimUpper(p, 1); p.wOff = [0, 0.006 * sin(2 * f), 0];
    return p;
  }],
  // stairs (or a steep climb): the knee comes up high onto the next step, the body leans into it
  // and rises step by step; the rifle at the low ready
  stairsUp: [1.05, (t, u) => {
    const p = pose0(), f = TAU * u;
    for (const [k, o] of [['R', 0], ['L', Math.PI]]) {
      const g = f + o, up = mx0(sin(g));
      p['thigh' + k] = [-0.35 - 0.75 * up + 0.3 * mx0(-sin(g)), 0, 0];
      p['shin' + k] = [0.25 + 1.0 * Math.pow(mx0(sin(g + 0.5)), 1.2), 0, 0];
      p['foot' + k] = [-0.25 * up, 0, 0];
    }
    p.hipsPos = [0, -0.05 + 0.035 * sin(2 * f), 0.02];
    p.hips = [0, 0.06 * sin(f), 0.02 * cos(f)];
    p.spine = [0.2, -0.08 * sin(f), 0]; p.chest = [0.04, -0.03 * sin(f), 0]; p.head = [-0.16, 0.03 * sin(f), 0];
    p.wOff = [0, -0.012 * sin(2 * f), 0];
    return p;
  }],
  // down stairs: knees bent, the body upright and set back a little, eyes on the steps
  stairsDown: [1.0, (t, u) => {
    const p = pose0(), f = TAU * u;
    for (const [k, o] of [['R', 0], ['L', Math.PI]]) {
      const g = f + o;
      p['thigh' + k] = [-0.2 - 0.3 * sin(g), 0, 0];
      p['shin' + k] = [0.45 + 0.55 * Math.pow(mx0(-cos(g)), 1.3), 0, 0];
      p['foot' + k] = [0.15 * mx0(sin(g)), 0, 0];
    }
    p.hipsPos = [0, -0.09 + 0.03 * sin(2 * f), -0.02];
    p.hips = [0, 0.05 * sin(f), 0.025 * cos(f)];
    p.spine = [-0.04, -0.06 * sin(f), 0]; p.chest = [0, -0.02 * sin(f), 0]; p.head = [0.22, 0.02 * sin(f), 0];
    p.wOff = [0, 0.01 * sin(2 * f), 0];
    return p;
  }],
  // sliding down a steep hill: seated, feet first, leaning back; the leading leg out straight, the
  // other bent to steer; the left hand drags behind as a brake, the right keeps the rifle up
  slide: [1.2, (t, u) => {
    const p = pose0(), f = TAU * u, j = 0.012 * sin(6 * f) + 0.006 * sin(17 * f);
    p.hipsPos = [0, -0.72 + j, -0.12];
    p.hips = [0, 0.08, 0.04 * sin(f)];
    p.thighR = [-1.35, 0, -0.1]; p.shinR = [0.2, 0, 0]; p.footR = [-0.2, 0, 0];
    p.thighL = [-1.0, 0, 0.18]; p.shinL = [1.25, 0, 0]; p.footL = [-0.3, 0, 0];
    p.spine = [-0.38, 0, 0.04]; p.chest = [-0.05, 0.1, 0]; p.head = [0.42, -0.08 + 0.03 * sin(f), 0];
    p.lG = 0; p.lW = 1; p.lTW = [0.34, 0.22 + j, -0.38]; p.lPole = [1, -0.4, -0.6];
    p.wOff = [0, j, 0];
    return p;
  }],
  reload: [2.8, (t) => {
    const p = stance(pose0());
    const tl = env(t, 0, 0.3, 2.45, 2.8);
    p.wOff = [0.03 * tl, 0.09 * tl, 0.06 * tl]; p.wRot = [-0.1 * tl, 0.25 * tl, 0.5 * tl];
    const lk = env(t, 0.2, 0.45, 2.2, 2.55);
    p.head = [0.35 * lk, 0.25 * lk, 0]; p.spine = [0.05 * lk, 0, 0];
    let i = 0;
    const K = RELOAD_KEYS;
    while (i < K.length - 2 && t > K[i + 1][0]) i++;
    const a = K[i], b = K[i + 1], s = sm01((t - a[0]) / (b[0] - a[0]));
    p.lMag = a[1] + (b[1] - a[1]) * s; p.lMagOff = lerpA(a[2], b[2], s); p.lT = lerpA(a[3], b[3], s); p.lPole = lerpA(a[4], b[4], s);
    p.lG = 1 - env(t, 0.0, 0.35, 2.4, 2.8); p.lH = 1;
    p.mag = t >= 0.45 && t < 2.12 ? 1 : 0; p.magFall = t >= 0.85 && t < 1.3 ? t - 0.85 : -1; p.magHide = t >= 1.15 && t < 1.33 ? 1 : 0;
    return p;
  }],
  throwGrenade: [1.6, (t) => {
    const p = stance(pose0());
    const e = env(t, 0, 0.2, 1.25, 1.55);
    // the left hand keeps the rifle, muzzle down; the right hand throws
    p.wRot = [0.9 * e, 0.2 * e, 0.3 * e]; p.wOff = [0.06 * e, -0.08 * e, 0.08 * e];
    p.rG = 1 - e; p.rH = 0; p.rPole = [-1, -0.4, -0.4]; p.rT = pathK(THROW_UK, t / 1.6);
    const wind = env(t, 0.45, 0.8, 0.82, 1.0), thr = env(t, 0.85, 1.0, 1.15, 1.5);
    p.spine = [-0.1 * wind + 0.2 * thr, -0.45 * wind + 0.35 * thr, 0]; p.chest = [-0.08 * wind + 0.1 * thr, -0.15 * wind + 0.15 * thr, 0];
    p.thighL = [-0.12 - 0.25 * thr, 0, 0.05]; p.shinL = [0.16 + 0.2 * thr, 0, 0]; p.thighR = [0.12 + 0.12 * thr, 0, -0.05];
    p.head = [0.15 * env(t, 0.1, 0.3, 0.4, 0.55), 0.35 * wind - 0.2 * thr, 0];
    return p;
  }],
  jump: [1.1, (t) => keyed(JUMP_KEYS, t)],
  proneAim: [2.4, (t, u) => {
    const p = prone(pose0());
    p.wOff = [0.003 * sin(TAU * u), 0, 0.002 * sin(2 * TAU * u)];
    return p;
  }],
  // firing: one trigger pull of a rifle (a burst), its recoil (shootClips; a figure rebakes them for its weapon: setRecoil)
  ...shootClips(),
  // casualties (ai/casualty.js): down wounded, dragged, the rescuer dragging, first aid; cover fire (an
  // automatic string from a crouch, again and again: the man keeping their heads down)
  ...CAS_CLIPS,
  coverFire: shootClips(recoilSpec('rifle', { mode: 'auto', rounds: 8 })).crouchShoot,
  // the secondary from the back: the right hand over the shoulder, the carbine round to the front
  drawSecondary: [1.2, (t) => {
    const p = stance(pose0());
    const e = sm01((t - 0.35) / 0.6);
    p.sling = 1 - e;
    p.rG = sm01((t - 0.75) / 0.3); p.rH = 0; p.rPole = [-1, -0.2, -0.3];
    p.rT = pathK([[0, [-0.25, 0.97, 0.07]], [0.3, [-0.2, 1.62, -0.12]], [0.5, [-0.2, 1.62, -0.12]], [1, [-0.12, 1.25, 0.2]]], t / 1.2);
    p.lG = sm01((t - 0.85) / 0.3); p.lH = 0; p.lT = [0.25, 0.97, 0.07];
    p.head = [0, -0.35 * env(t, 0.05, 0.25, 0.45, 0.7), 0];
    return p;
  }],
  deployDrone: [7.0, (t) => droneDeploy(t)],
  droneControl: [3.0, (t, u) => {
    const p = droneKneel(pose0(), 1);
    p.lT = [0.075 + 0.006 * sin(TAU * u * 2), 1.12, 0.28]; p.rT = [-0.075 + 0.005 * sin(TAU * u * 3 + 1), 1.12, 0.28];
    p.head = [-0.05, 0.08 * sin(TAU * u), 0];
    return p;
  }],
  // at a desk: seated, the rifle slung, hands on the keyboard and mouse, eyes going from screen to screen
  deskSit: [6.0, (t, u) => {
    const p = pose0(), f = TAU * u;
    p.hipsPos = [0, -0.5, -0.04]; p.thighR = [-1.5, 0, -0.06]; p.thighL = [-1.5, 0, 0.06]; p.shinR = [1.5, 0, 0]; p.shinL = [1.5, 0, 0];
    p.spine = [0.1, 0, 0]; p.head = [-0.14 + 0.05 * sin(f * 2), 0.38 * sin(f) + 0.1 * sin(f * 3), 0];
    p.sling = 1; p.lG = 0; p.rG = 0; p.lH = 0; p.rH = 0; p.lW = 1; p.rW = 1; p.lPole = [1, -0.6, -0.5]; p.rPole = [-1, -0.6, -0.5];
    p.lTW = [0.17 + 0.015 * sin(f * 4), 0.79, 0.44]; p.rTW = [-0.19 + 0.04 * sin(f * 3 + 1), 0.79, 0.42 + 0.03 * sin(f * 5)];
    return p;
  }],
  // in a boat (sim/boatCrew.js; boatClipPose): rowing, paddling, at the helm, hiking out, sitting,
  // aiming and firing over the side. The phase of the first four is the boat's (OperatorFigure.setPhase)
  boatRow: [2.0, (t, u) => boatClipPose('boatRow', u)],
  boatPaddle: [2.6, (t, u) => boatClipPose('boatPaddle', u)],
  boatHelm: [2.0, (t, u) => boatClipPose('boatHelm', u)],
  boatHike: [2.0, (t, u) => boatClipPose('boatHike', u)],
  boatSit: [6.0, (t, u) => boatClipPose('boatSit', u)],
  sitAim: [2.6, (t, u) => boatClipPose('sitAim', u)],
  sitShoot: [1.2, (t, u) => boatClipPose('sitShoot', u, t)],
  // in a car (carClipPose): at the wheel, its phase the steering wheel's angle; a passenger
  carDrive: [2.0, (t, u) => carClipPose('carDrive', u)],
  carSit: [6.0, (t, u) => carClipPose('carSit', u)],
  // getting in: to the door, open it, in, shut it (sim/occupants.js holds the phase)
  carEnter: [2.15, (t, u) => carEnterPose(u)],
  carDoorClose: [0.8, (t, u) => carDoorClosePose(u)],
  carExit: [2.4, (t, u) => carExitPose(u)],
  // step by step (FEAT-328): a plain stance under the IK that puts him on the car's points
  carStep: [1.0, () => carStepPose()],
  // a tank commander up in his hatch, looking round (ai/tankCrew.js)
  tankHatch: [8.0, (t, u) => tankHatchPose(u)],
  // a spell cast (ai/magic.js): the staff thrust out; the arms up to the sky (the weather, the day)
  castSpell: [0.8, (t) => castPose('castSpell', t)],
  castSky: [2.2, (t) => castPose('castSky', t)],
  // on a motorcycle or a bicycle (bikeClipPose): the ride's phase the bars' turn, the pedalling's the
  // crank's, getting on's and the vault's how far through (sim/bikeDynamics.js riderAnim)
  bikeRide: [2.0, (t, u) => bikeClipPose('bikeRide', u)],
  bikeFootDown: [3.0, (t, u) => bikeClipPose('bikeFootDown', u)],
  bikePedal: [1.0, (t, u) => bikeClipPose('bikePedal', u)],
  bikeWheelie: [2.0, (t, u) => bikeClipPose('bikeWheelie', u)],
  bikeStand: [2.0, (t, u) => bikeClipPose('bikeStand', u)],
  bikeMount: [1.3, (t, u) => bikeClipPose('bikeMount', u)],
  bikeVault: [1.1, (t, u) => bikeClipPose('bikeVault', u)],
  bikeFall: [1.2, (t, u) => bikeClipPose('bikeFall', u)],
  bikeAim: [2.6, (t, u) => bikeClipPose('bikeAim', u)],
  bikeShoot: [1.2, (t, u) => bikeClipPose('bikeShoot', u, t)],
  // on a horse (horseClipPose): riding (its loop the horse's stride's rocking), a lance couched, a cut with the sword
  horseRide: [1.2, (t, u) => horseClipPose('horseRide', u, t)],
  horseLance: [0.8, (t, u) => horseClipPose('horseLance', u, t)],
  horseSword: [1.3, (t, u) => horseClipPose('horseSword', u, t)],
  // the horse archer (sim/formations.js): the draw from the saddle, to the left as he passes, back over the rump
  horseBow: [1.1, (t, u) => horseClipPose('horseBow', u, t)],
  horseBowBack: [1.1, (t, u) => horseClipPose('horseBowBack', u, t)],
  // flying the drone on a search: bigger stick inputs, the head turning with it
  droneScout: [4.0, (t, u) => {
    const p = droneKneel(pose0(), 1);
    const f = TAU * u;
    p.lT = [0.075 + 0.014 * sin(f * 3), 1.12 + 0.006 * sin(f * 5), 0.28]; p.rT = [-0.075 + 0.016 * sin(f * 2 + 1), 1.12, 0.28 + 0.008 * sin(f * 4)];
    p.head = [-0.08 + 0.05 * sin(f * 2), 0.35 * sin(f), 0.06 * sin(f)]; p.spine[1] = 0.12 * sin(f);
    return p;
  }],
  // the flame gun: only standing, aimed from the hip
  flame: [2.0, (t, u) => {
    const p = stance(pose0()), f = TAU * u;
    aimUpper(p, 1);
    p.wOff = [0.006 * sin(f * 3), -0.05, 0.004 * sin(f * 5)];
    return p;
  }],
  crawl: [2.0, (t, u) => {
    const p = pose0(), f = TAU * u, s = sin(f);
    p.hips = [1.45, 0.06 * s, 0.04 * s]; p.hipsPos = [0, -0.82, 0]; p.spine = [-0.05, -0.05 * s, 0]; p.neck = [-0.25, 0, 0]; p.head = [-1.0, 0.1 * s, 0];
    p.cw = 1; p.cButt = [-0.13, 1.3, 0.05]; p.cDir = [0.12, 1, 0]; p.cUp = [0, 0, -1]; p.wOff = [0, 0.05 * s, 0]; p.rPole = [-1, 0, 0.6]; p.lPole = [1, 0, 0.6];
    p.thighR = [-0.1, 0, -(0.12 + 0.5 * mx0(s))]; p.shinR = [0.2 + 0.6 * mx0(s), 0, 0]; p.thighL = [-0.1, 0, 0.12 + 0.5 * mx0(-s)]; p.shinL = [0.2 + 0.6 * mx0(-s), 0, 0];
    p.footR = [0.4, 0, 0]; p.footL = [0.4, 0, 0];
    return p;
  }],
  swim: [1.6, (t, u) => {
    const p = pose0(), f = TAU * u;
    p.hips = [1.45, 0, 0]; p.hipsPos = [0, -0.6 + 0.03 * sin(f), 0]; p.neck = [-0.3, 0, 0]; p.head = [-0.9, 0, 0]; p.sling = 1;
    p.lG = 0; p.rG = 0; p.lH = 0; p.rH = 0;
    const lt = pathK(SWIM_K, u);
    p.lT = lt; p.rT = [-lt[0], lt[1], lt[2]]; p.lPole = [1, 0, -0.6]; p.rPole = [-1, 0, -0.6];
    p.thighR = [0.22 * sin(2 * f), 0, 0]; p.thighL = [-0.22 * sin(2 * f), 0, 0]; p.shinR = [0.3 + 0.25 * sin(2 * f + 1), 0, 0]; p.shinL = [0.3 - 0.25 * sin(2 * f + 1), 0, 0];
    p.footR = [0.6, 0, 0]; p.footL = [0.6, 0, 0];
    return p;
  }],
  signalMove: [1.6, (t) => {
    const p = stance(pose0());
    const g = env(t, 0.05, 0.25, 1.25, 1.55);
    p.lG = 1 - g; p.lH = 0; p.lPole = [1, -0.6, -0.4];
    p.lT = pathK([[0, [0.3, 1.72, 0.22]], [0.35, [0.3, 1.72, 0.22]], [0.55, [0.28, 1.74, 0.26]], [0.8, [0.22, 1.42, 0.62]], [1, [0.22, 1.42, 0.62]]], t / 1.6);
    p.head = [0, 0.45 * env(t, 0.1, 0.35, 1.1, 1.4), 0]; p.chest = [0, 0.15 * g, 0]; p.wOff = [0, -0.04 * g, 0];
    return p;
  }],
  signalHalt: [1.6, (t) => {
    const p = stance(pose0());
    const g = env(t, 0.05, 0.3, 1.2, 1.5);
    p.lG = 1 - g; p.lH = 0; p.lPole = [1, -0.2, 0]; p.lT = [0.48, 1.7, 0.06]; p.head = [0, 0.3 * g, 0]; p.wOff = [0, -0.04 * g, 0];
    return p;
  }],
  signalDown: [1.6, (t) => {
    const p = stance(pose0());
    const g = env(t, 0.05, 0.25, 1.25, 1.5);
    p.lG = 1 - g; p.lH = 0; p.lPole = [1, -0.5, -0.3];
    p.lT = [0.32, 1.3 - 0.08 * mx0(sin((t - 0.25) * TAU * 2)), 0.45]; p.head = [0, 0.35 * g, 0]; p.chest = [0.05 * g, 0.1 * g, 0]; p.wOff = [0, -0.04 * g, 0];
    return p;
  }],
  // keying the radio on the chest (the push-to-talk on the left shoulder strap), head to the mic
  radio: [2.4, (t) => {
    const p = stance(pose0());
    const g = env(t, 0.05, 0.35, 1.95, 2.35);
    p.lG = 1 - g; p.lH = 0; p.lPole = [1, -0.9, 0.1]; p.lT = [0.1, 1.36, 0.21];
    p.head = [0.12 * g, 0.25 * g, 0.18 * g]; p.chest = [0.04 * g, 0.12 * g, 0]; p.wOff = [0, -0.04 * g, 0];
    return p;
  }],
  hit: [0.6, (t, u) => {
    const p = pose0();
    const e = u < 0.14 ? sm01(u / 0.14) : 1 - sm01((u - 0.14) / 0.86);
    p.chest = [-0.36 * e, 0.25 * e, 0.1 * e]; p.spine = [-0.15 * e, 0.12 * e, 0]; p.head = [-0.35 * e, -0.2 * e, 0]; p.thighR = [-0.18 * e, 0, 0]; p.shinR = [0.38 * e, 0, 0]; p.footR = [-0.15 * e, 0, 0];
    p.hipsPos = [0, -0.045 * e, -0.04 * e]; p.wOff = [0, 0.035 * e, -0.025 * e]; p.wRot = [0, 0, 0.25 * e];
    return p;
  }],
  die: [1.45, (t) => keyed(DIE_KEYS, t)],
  // picking a rifle up from the ground (unarmed only): crouch, reach, stand
  pickup: [1.3, (t) => {
    const p = pose0();
    const e = env(t, 0, 0.4, 0.8, 1.25);
    const c = crouchLegs(pose0());
    for (const k of ['hipsPos', 'thighR', 'thighL', 'shinR', 'shinL', 'footR', 'footL']) p[k] = c[k].map((v) => v * e);
    p.spine = [0.55 * e, 0, 0]; p.chest = [0.3 * e, 0, 0]; p.head = [-0.3 * e, 0, 0];
    p.rG = 0; p.lG = 0; p.rH = 0; p.lH = 0;
    p.rT = lerpA([-0.25, 0.97, 0.07], [-0.08, 1.12, 0.56], e); p.lT = lerpA([0.25, 0.97, 0.07], [0.12, 1.1, 0.52], e);
    p.rPole = [-0.4, -0.2, -1]; p.lPole = [0.4, -0.2, -1];
    return p;
  }],
  // weapon switching: each put-away ends with the hands free at his sides, each draw starts there
  holsterRifle: [PUT_T, (t) => holster(t / PUT_T)],
  drawRifle: [DRAW_T.rifle, (t) => holster(1 - t / DRAW_T.rifle)],
  holsterSecondary: [PUT_T, (t) => CLIPS.drawSecondary[1](DRAW_T.secondary * (1 - t / PUT_T))],
  drawKnife: [DRAW_T.knife, (t) => knifeDraw(t)],
  sheathKnife: [PUT_T, (t) => knifeDraw(DRAW_T.knife * (1 - t / PUT_T))],
  knifeReady: [2.0, (t, u) => knifeStance(pose0(), TAU * u)],
  pistolHold: [2.0, (t, u) => pistolHoldPose(pose0(), TAU * u)],
  stab: [0.7, (t) => stabPose(t)],
  // the sword (a knight's, a samurai's): on guard, a cut, a thrust
  swordGuard: [2.0, (t, u) => swordStance(pose0(), TAU * u)],
  swordCut: [0.75, (t) => swordCutPose(t)],
  swordThrust: [0.65, (t) => swordThrustPose(t)],
    throwShuriken: [SHURIKEN_T, (t) => {
    const p = stance(pose0());
    const e = env(t, 0, 0.1, 0.45, SHURIKEN_T);
    p.sling = 1; p.lG = 0; p.rG = 0; p.lH = 0; p.rH = 0; p.lW = 1; p.rW = 1;
    p.lTW = [0.23, 0.93, 0.03];
    p.rPole = [-1, -0.4, -0.4];
    p.rT = pathK(SHURIKEN_K, t / SHURIKEN_T);
    p.spine = [0.12 * e, -0.3 * env(t, 0, 0.18, 0.3, 0.45), 0];
    p.head = [0.05 * e, 0.25 * env(t, 0, 0.2, 0.38, 0.6), 0];
    return p;
  }],
  throwFlash: [1.6, (t) => {
    const p = stance(pose0());
    const e = env(t, 0, 0.2, 1.25, 1.55);
    // the left hand keeps the rifle, muzzle down; the right bowls the flash-bang underarm
    p.wRot = [0.9 * e, 0.2 * e, 0.3 * e]; p.wOff = [0.06 * e, -0.08 * e, 0.08 * e];
    p.rG = 1 - e; p.rH = 0; p.rPole = [-1, -0.5, -0.2]; p.rT = pathK(FLASH_K, t / 1.6);
    const wind = env(t, 0.5, 0.8, 0.82, 1.0), thr = env(t, 0.85, 1.0, 1.1, 1.5), c = Math.max(wind, thr);
    p.hipsPos = [0, -0.1 * c, 0];
    p.thighL = [-0.12 - 0.45 * c, 0, 0.05]; p.shinL = [0.16 + 0.6 * c, 0, 0]; p.footL = [-0.15 * c, 0, 0];
    p.thighR = [0.12 + 0.05 * c, 0, -0.05]; p.shinR = [0.12 + 0.35 * c, 0, 0]; p.footR = [-0.2 - 0.3 * c, 0, 0];
    p.spine = [0.25 * c, -0.25 * wind + 0.15 * thr, 0]; p.head = [0.15 * env(t, 0.1, 0.3, 0.4, 0.55) - 0.2 * c, 0.3 * wind - 0.15 * thr, 0];
    return p;
  }],
  rappel: [1.8, (t, u) => rappelPose(pose0(), u)],
  // the team's assault rappel (ai/rope.js RAPPEL_QUICK): the same bound, quicker
  rappelQuick: [RAPPEL_QUICK.bound, (t, u) => rappelPose(pose0(), u)],
  // in through a window off the rope (ai/rope.js WINDOW; ai/windowEntry.js): hanging braced beside
  // the pane, looking along the wall; a glass breaker set on it (the brake hand locked off, the
  // other reaching to the glass); the swing: knees in, a hard push off, legs out straight ahead
  // as he comes back in, feet first
  rappelHold: [2.6, (t, u) => {
    const p = rappelPose(pose0(), 0);
    p.head = [0.25, 0.45 * sin(TAU * u), 0];
    return p;
  }],
  placeBreaker: [WINDOW.place, (t) => {
    const p = rappelPose(pose0(), 0), r = env(t, 0.15, 0.55, 1.1, WINDOW.place - 0.05);
    p.spine = [0.1 + 0.25 * r, -0.2 * r, 0]; p.head = [0.1, -0.25 * r, 0];
    p.lTW = [0.05 + 0.1 * r, 1.42 - 0.2 * r, 0.05 + 0.45 * r];
    return p;
  }],
  windowSwing: [WINDOW.swing, (t, u) => {
    const p = rappelPose(pose0(), 0), tuck = env(u, 0, 0.08, 0.3, 0.5), kick = env(u, 0.45, 0.6, 0.9, 1.01);
    for (const s of ['R', 'L']) {
      p['thigh' + s][0] = -0.6 - 0.6 * tuck - 0.85 * kick;
      p['shin' + s][0] = 0.2 + 1.1 * tuck - 0.1 * kick;
      p['foot' + s][0] = -0.35 * (tuck + kick);
    }
    p.hips = [-0.6 - 0.3 * kick, 0, 0];
    p.spine = [0.1 + 0.25 * kick, 0, 0]; p.head = [0.35 + 0.2 * kick, 0, 0];
    p.rTW = [-0.12, 1.3, -0.18 - 0.2 * kick]; p.lTW = [0.05, 1.45, -0.05 - 0.2 * kick];
    return p;
  }],
  // the rope drill (ai/ropeTeam.js): a rope tied off and thrown down; on one knee, weapon up, scanning his sector
  anchorRope: [ROPE_T.anchor, (t) => anchorPose(t)],
  throwRope: [ROPE_T.throw, (t) => throwRopePose(t)],
  kneelAim: [2.6, (t, u) => {
    const p = kneelLegs(pose0()), f = TAU * u;
    aimUpper(p, 1); p.spine[1] += 0.06 * sin(f); p.chest[1] += 0.05 * sin(f); p.wOff = [0.003 * sin(f), 0.003 * sin(2 * f), 0];
    return p;
  }],
  rappelStart: [1.8, (t) => keyed(RAPPEL_START, t)],
  rappelEnd: [1.4, (t) => keyed(RAPPEL_END, t)],
  // ropes and cables (ai/rope.js): fast-roping, the zipline (on the pulley, hand over hand), falling off one
  fastRope: [1.2, (t, u) => fastRopePose(pose0(), u)],
  zipline: [1.6, (t, u) => ziplinePose(pose0(), u)],
  zipHand: [1.4, (t, u) => zipHandPose(pose0(), u)],
  ropeFall: [0.8, (t, u) => ropeFallPose(pose0(), u)],
  peekOver: [3.0, (t, u) => peek(pose0(), TAU * u, false)],
  peekOverAim: [2.4, (t, u) => peek(pose0(), TAU * u, true)],
  // parkour (ai/parkour.js MOVES: their durations and root paths)
  ...Object.fromEntries(Object.keys(PK_KEYS).map((k) => [k, [PK_MOVES[k].dur, pkClip(k, PK_KEYS[k])]])),
  // combat rolls (ai/evade.js ROLLS: their durations and root paths)
  ...Object.fromEntries(Object.keys(RL_KEYS).map((k) => [k, [ROLLS[k].dur, rlClip(k, RL_KEYS[k])]])),
  // hand-to-hand (ai/melee.js): the guard, strikes, kicks, defence, the clinch and throws (pairs), down and up again
  ...MELEE_CLIPS,
  // gear: the weapon dropped, the pack taken off and put down, picking things up
  ...GEAR_CLIPS,
  // the retreat: backing off aiming, the fireman's carry (both men), setting a tripwire
  ...RETREAT_CLIPS,
  // peeking over a wall and round corners, slicing the pie; the hand torch drawn and put away
  ...PEEK_TORCH_CLIPS,
  ...CLOTH_ACT_CLIPS,
  // a door by its handle or slid, walked through, closed behind him (FEAT-456: sim/doorWalk.js)
  ...DOOR_ACT_CLIPS,
  // a phone call and a text: the phone from the pocket, at the ear, in both hands, put away (FEAT-458: sim/phoneCalls.js)
  ...PHONE_ACT_CLIPS,
  // the stretcher's two-man carry, the hurt on it, the fire hose (FEAT-467: world/life/ambulance.js, fireCrew.js)
  ...RESCUE_CLIPS,
};
// the rest pose a blank custom clip (ai/customAnims.js) is keyed over: standing, the weapon slung, the arms down at his sides
CLIPS._rest = [1, () => freeHands(stance(pose0()), [0.23, 0.93, 0.03], [-0.23, 0.93, 0.03], [1, -0.3, -0.6], [-1, -0.3, -0.6])];
// (FEAT-495, WP-GOWN3: a civilian's rest and walk, a person from a picture's (the user: "it rigs but puts the soldier stance on
// it, instead use calm rest position and make it walk"): standing easy, both legs straight, the weight even, the arms relaxed
// at the sides and a breath; walking with them swinging loose. Not the soldier's stance nor his fists up (the unarmed idle is
// the guard): OperatorFigure.clipName plays these for idle and walk when he is calm, CALM_AS)
// (the hands out past the hips (x 0.3): nearer in (0.21, 0.23), a woman's wider hips took the arms behind them, the hands
// seen at her back; below the arm's reach, so the arms hang straight)
// (WP-SCRIPTRUN2, the lead: "the rest pose holds the fists forward": at y 0.8 a smaller woman's straight arm did not reach so far
// down, so her elbows bent and her forearms came forward; lower (0.66), out of any arm's reach, the arms hang straight; and the
// hands relaxed, not the unarmed fist: operator/figureDetail.js handPoseOf)
// (WP-SUITEFIX4 then WP-SCRIPTRUN2: out to x 0.36: the arm hanging straight to a lower hand brings the forearm's sleeve in to
// the hip, and the pirate's shirt sleeve came over his baldric at his left hip (16 faces at x 0.3, still over at 0.32 and
// 0.34, 2 at 0.36, none at 0.4: test/pirateKit.test.js); the arms 5° further out from the sides, still straight)
// (fingers: each hand's long axis in its own bind frame (its wrist to its middle finger's root: the human rig file's digits; the
// bind holds a rifle, the hands not mirrored): a calm hand's fingers turned onto its forearm's line, lAl / rAl; knuckles: its
// knuckles' line there (ring to index), turned forward: the palm to the thigh)
// (WP-SCRIPTRUN3, the lead: "the hands held out from her sides": a person in a long gown (her gait 'gown': no baldric nor sash at her
// hips) rests and walks with her arms nearer her sides, at x near (gownIdle, gownWalk): straight past her hips, beside her thighs)
// (twist: the share of a calm hand's twist turned in the forearm in a gown's rest and walk, lTw / rTw; align: there its lAl / rAl,
// the wrist left a little bent as a relaxed one is: the bind's rifle grip straightened whole wrung the wrist's skin into a lump)
// (WP-SCRIPTRUN4, the lead: "the hands still held a little away from the thighs, fingers spread": with the palm turned to her
// thigh and the fingers curled to it (align, the pose calm) near 0.3 lays a slim woman's fingertips on her gown beside her
// thighs, the average man's 3 cm off, a wide-hipped woman's 1 cm into it (the live cloth gives); the wrist's lump was the arm's and the
// hand's meshes each rigid at the wrist (rig.js wristShare now shares it), not the twist: twist 0 (the forearm turned by a share
// of the hand's twist turned the elbow's skin with it, a ridge there; the hand's twist is spread along the forearm by the
// skinning, skinning.json elbow.twist) and align 0.95 (the palm to her thigh, the wrist hardly bent: not cocked in the walk);
// her fingers gently curled and together: figureDetail.js handPoseOf, the rig's pose calm)
export const CALM_HANDS = { l: [0.36, 0.66, 0.04], r: [-0.36, 0.66, 0.04], near: 0.3, twist: 0, align: 0.95, lPole: [1, -0.3, -0.6], rPole: [-1, -0.3, -0.6], swing: 0.13, fingers: { L: [0.05, -0.052, 0.027], R: [0.04, -0.061, 0.025] }, knuckles: { L: [0.027, 0.033, 0.004], R: [0.045, 0.017, 0.014] } };
/** The calm rest with the hands at CALM_HANDS l and r (at 'l'), or a gown's at x near (at 'near'), tw of their twist in the forearms. */
const calmRest = (at, tw = 0) => (t, u) => {
  const H = CALM_HANDS, L = at === 'l' ? H.l : [H.near, H.l[1], H.l[2]], R = at === 'l' ? H.r : [-H.near, H.r[1], H.r[2]], p = freeHands(pose0(), L, R, H.lPole, H.rPole), f = TAU * u;
  p.chest = [IDLE.chest * sin(f), 0, 0]; p.spine = [IDLE.spine * sin(f), 0, 0]; p.head = [IDLE.headPitch * sin(f), IDLE.headYaw * sin(f + 0.9), 0];
  p.lAl = p.rAl = at === 'near' ? H.align : 1;
  p.lTw = p.rTw = tw;
  return p;
};
CLIPS.calmIdle = [IDLE.period, calmRest('l')];
// (WP-SCRIPTRUN3: in a gown, her arms nearer her sides: CALM_HANDS.near)
CLIPS.gownIdle = [IDLE.period, calmRest('near', CALM_HANDS.twist)];
CLIPS.calmWalk = [1.1, (t, u) => {
  const H = CALM_HANDS, f = TAU * u, s = sin(f);
  const p = freeHands(walkLegs(pose0(), f, 0.42), [H.l[0], H.l[1] + 0.02, H.l[2] + H.swing * s], [H.r[0], H.r[1] + 0.02, H.r[2] - H.swing * s], H.lPole, H.rPole);
  p.spine = [0.03, -0.08 * s, 0]; p.chest = [0.01, -0.03 * s, 0]; p.head = [-0.02, 0.03 * s, 0];
  p.lAl = p.rAl = 1;
  return p;
}];
// (FEAT-495, WP-SCRIPTRUN2, the user: "walking, the legs go through the dress": in a narrow long skirt short steps, the knee
// bent less (sim/clothPattern.js clothGait, garments.json gown.walk), so her legs stay within the hem's reach)
CLIPS.gownWalk = [1.1, (t, u) => {
  const H = CALM_HANDS, W = gaitOf('gown'), f = TAU * u, s = sin(f);
  const p = freeHands(walkLegs(pose0(), f, W.amp, W.knee), [H.near, H.l[1] + 0.02, H.l[2] + 0.6 * H.swing * s], [-H.near, H.r[1] + 0.02, H.r[2] - 0.6 * H.swing * s], H.lPole, H.rPole);
  p.spine = [0.02, -0.06 * s, 0]; p.chest = [0.01, -0.02 * s, 0]; p.head = [-0.02, 0.02 * s, 0];
  p.hips = [0, 0.1 * s, 0.03 * cos(f)];
  p.lAl = p.rAl = H.align;
  p.lTw = p.rTw = H.twist;
  return p;
}];
/** What a calm man's idle and walk become (OperatorFigure.calmNow: a civilian, a blank person with nothing in his hands). */
export const CALM_AS = { idle: 'calmIdle', walk: 'calmWalk' };

export const ONCE = { pilumThrow: 1, deployDrone: 1, drawSecondary: 1, radio: 1, hit: 1, die: 1, reload: 1, jump: 1, signalMove: 1, signalHalt: 1, signalDown: 1, throwGrenade: 1, pickup: 1, throwShuriken: 1,
  placeBreaker: 1, windowSwing: 1,
  holsterRifle: 1, drawRifle: 1, holsterSecondary: 1, drawKnife: 1, sheathKnife: 1, stab: 1, swordCut: 1, swordThrust: 1, throwFlash: 1, rappelStart: 1, rappelEnd: 1, anchorRope: 1, throwRope: 1, ...PARKOUR, ...ROLL, ...MELEE_ONCE, dropWeapon: 1, pickupOne: 1, dropPack: 1, packOn: 1, placeCharge: 1, detonate: 1, spearThrust: 1, bowTake: 1, bowDraw: 1, bowStow: 1, blowTake: 1, blowShot: 1, xbowSpanStirrup: 1, xbowSpanLever: 1, ...PEEK, ...TORCH_CLIPS, curtainAside: 1, clothSlash: 1, ...Object.fromEntries(Object.keys(DOOR_CLIPS).map((n) => [n, 1])), ...PHONE_ONCE };
/** Ground speed each moving clip is made for (m/s). */
export const MOVING = { walk: 1.35, calmWalk: 1.35, gownWalk: gaitOf('gown').speed, run: 3.4, aimWalk: 1.0, crawl: 0.35, swim: 0.6, stairsUp: 0.9, stairsDown: 1.0, slide: 2.6 };
export const AIMING = { aim: 1, shoot: 1, crouchAim: 1, crouchShoot: 1, kneelAim: 1, kneelShoot: 1, aimWalk: 1, flame: 1, peekWall: 1, leanLeft: 1, leanRight: 1, sliceLeft: 1, sliceRight: 1 };
export const LABELS = { idle: 'Idle', walk: 'Walk', calmIdle: 'Rest (calm: the arms at the sides)', calmWalk: 'Walk (calm: the arms loose)', gownIdle: 'Rest (calm, in a gown: the arms nearer the sides)', gownWalk: 'Walk (calm, short steps: a narrow long skirt)', run: 'Run', stairsUp: 'Stairs up', stairsDown: 'Stairs down', slide: 'Slide (hill)', crouch: 'Crouch', aim: 'Aim', shoot: 'Shoot', crouchAim: 'Crouch aim', crouchShoot: 'Crouch fire', aimWalk: 'Aim-walk',
  reload: 'Reload', throwGrenade: 'Grenade', jump: 'Jump', crawl: 'Crawl', proneAim: 'Prone aim', proneShoot: 'Prone fire', drawSecondary: 'Draw 2nd', flame: 'Flame gun', deployDrone: 'Drone', droneControl: 'Drone ctrl', droneScout: 'Drone scout', deskSit: 'Desk', swim: 'Swim', signalMove: 'Sig: move', signalHalt: 'Sig: halt', signalDown: 'Sig: down', radio: 'Radio', hit: 'Hit', die: 'Die',
  holsterRifle: 'Sling rifle', drawRifle: 'Draw rifle', holsterSecondary: 'Sling 2nd', drawKnife: 'Draw knife', sheathKnife: 'Sheathe knife', knifeReady: 'Knife ready', stab: 'Stab', pistolHold: 'Pistol at gunpoint (one handed)', swordGuard: 'Sword: on guard', swordCut: 'Sword: cut', swordThrust: 'Sword: thrust',
  throwFlash: 'Flash-bang', throwShuriken: 'Shuriken throw', rappelStart: 'Rappel: over', rappelHold: 'Rappel: hanging at a window', placeBreaker: 'A glass breaker set on the pane', windowSwing: 'In through the window, feet first', rappel: 'Rappel', rappelEnd: 'Rappel: off', fastRope: 'Fast rope', rappelQuick: 'Rappel (assault, quick)', anchorRope: 'Anchor a rope (kneel, tie off)', throwRope: 'Throw a rope down', kneelAim: 'Kneel aim (one knee)', kneelShoot: 'Kneel fire', zipline: 'Zipline', zipHand: 'Cable: hand over hand', ropeFall: 'Fall off the rope', peekOver: 'Peek over', peekOverAim: 'Peek-over aim',
  vaultSpeed: 'Vault (speed)', vaultSide: 'Vault (side)', vaultStep: 'Vault (step-over)', climbJump: 'Climb up (jump)', mantle: 'Mantle', dropDown: 'Drop down', dropRoll: 'Drop down (roll)', slideCover: 'Slide into cover', ...ROLL_LABELS,
  woundedDown: 'Wounded down', dragCasualty: 'Drag casualty (rescuer + casualty)', dragged: 'Dragged (casualty)', firstAid: 'First aid', coverFire: 'Cover fire', ...MELEE_LABELS, ...GEAR_LABELS, ...CLOTH_LABELS, ...DOOR_LABELS, ...PHONE_LABELS, ...PEEK_TORCH_LABELS };
export { PARKOUR, ROLL };
// the retreat's clips (ai/retreat.js): the one-shots, their walking speeds, the aimed one, their names
Object.assign(ONCE, RETREAT_ONCE);
Object.assign(MOVING, { aimWalkBack: 1.0, fireCarry: 0.85 });
Object.assign(AIMING, { aimWalkBack: 1 });
Object.assign(LABELS, RETREAT_LABELS);
// the rescue gear's (FEAT-467): its one-shots, the carry's and the hose's walking speeds, their names
Object.assign(ONCE, RESCUE_ONCE);
Object.assign(MOVING, { stretcherHead: RESCUE.carry.walk, stretcherFoot: RESCUE.carry.walk, hoseAdvance: RESCUE.fireCrew.walk });
Object.assign(LABELS, RESCUE_LABELS);
/** Without a rifle: what each clip becomes. */
const UNARMED_AS = { shoot: 'aim', crouchShoot: 'crouchAim', kneelShoot: 'kneelAim', proneShoot: 'proneAim', reload: 'idle', flame: 'aim' };
/** Clips that do not care whether he has a rifle (they say where the weapons are themselves). */
const NO_UNARMED = { throwShuriken: 1, ...MELEE_CLIP, dropWeapon: 1, pickupOne: 1, dropPack: 1, woundedDown: 1, dragged: 1, dragCasualty: 1, firstAid: 1, drawSecondary: 1, deployDrone: 1, droneControl: 1, droneScout: 1, deskSit: 1, pickup: 1, swim: 1,
  holsterRifle: 1, drawRifle: 1, holsterSecondary: 1, drawKnife: 1, sheathKnife: 1, knifeReady: 1, stab: 1, pistolHold: 1, swordGuard: 1, swordCut: 1, swordThrust: 1, rappel: 1, rappelHold: 1, placeBreaker: 1, windowSwing: 1, rappelStart: 1, rappelEnd: 1, fastRope: 1, zipline: 1, zipHand: 1, ropeFall: 1 };
Object.assign(NO_UNARMED, RETREAT, ROPE_DRILL, Object.fromEntries(RESCUE_CLIP_NAMES.map((n) => [n, 1])), { _rest: 1, calmIdle: 1, gownIdle: 1, calmWalk: 1, gownWalk: 1, clothSlash: 1, xbowSpanStirrup: 1, xbowSpanLever: 1 }, Object.fromEntries(PHONE_CLIP_NAMES.map((n) => [n, 1])));
/** With the knife out (or empty-handed, the rifle on his back): what each clip becomes. */
const KNIFE_AS = { aim: 'knifeReady', shoot: 'knifeReady', crouchAim: 'crouch', crouchShoot: 'crouch', kneelAim: 'crouch', kneelShoot: 'crouch', aimWalk: 'walk', proneShoot: 'proneAim', reload: 'knifeReady', flame: 'knifeReady' };
const PRONE = { crawl: 1, proneAim: 1, proneShoot: 1, peekOver: 1, peekOverAim: 1 };
/** A flame trooper cannot shoot or reload; he fires the flame gun standing only. */
const TORCH_AS = { shoot: 'flame', crouchShoot: 'crouchAim', kneelShoot: 'kneelAim', proneShoot: 'proneAim', reload: 'idle' };

/** The unarmed version of a clip: hands that were on the rifle are free (hanging, swinging, guard). */
function unarm(name, base) {
  return (t, u) => {
    const p = base(t, u);
    const f = TAU * u, s = sin(f);
    let R = [-0.25, 0.97, 0.07], L = [0.25, 0.97, 0.07];
    let pr = [-0.4, -0.2, -1], pl = [0.4, -0.2, -1];
    if (name === 'walk' || name === 'aimWalk') {
      R = [-0.25, 0.98, 0.07 - 0.14 * s];
      L = [0.25, 0.98, 0.07 + 0.14 * s];
    } else if (name === 'run') {
      R = [-0.25, 1.14 + 0.1 * mx0(-s) + 0.04 * mx0(s), 0.04 - 0.25 * s];
      L = [0.25, 1.14 + 0.1 * mx0(s) + 0.04 * mx0(-s), 0.04 + 0.25 * s];
      pr = [-1, -0.2, -1]; pl = [1, -0.2, -1];
    } else if (name === 'crouch') {
      R = [-0.17, 1.0, 0.3]; L = [0.17, 1.0, 0.3];
    } else if (name === 'aim' || name === 'crouchAim' || name === 'shoot' || name === 'crouchShoot' || name === 'kneelAim' || name === 'kneelShoot') {
      R = [-0.13, 1.28, 0.27]; L = [0.13, 1.3, 0.3];
      pr = [-1, -1, 0]; pl = [1, -1, 0];
    } else if (PRONE[name]) {
      R = [-0.2, 1.78 + 0.08 * s, 0.13]; L = [0.2, 1.78 - 0.08 * s, 0.13];
      pr = [-1, 0, 0.6]; pl = [1, 0, 0.6];
    }
    const blend = (cur, def, g) => (g >= 1 ? def : lerpA(cur, def, g));
    p.rT = blend(p.rT, R, p.rG); p.lT = blend(p.lT, L, p.lG);
    if (p.rG > 0.5) p.rPole = pr;
    if (p.lG > 0.5) p.lPole = pl;
    p.rG = 0; p.lG = 0; p.rH = 0; p.lH = 0; p.lMag = 0;
    if (name === 'aim' || name === 'shoot' || name === 'crouchAim' || name === 'crouchShoot' || name === 'kneelAim' || name === 'kneelShoot') {
      // no rifle to aim: turn back to face forward
      p.spine[1] = 0; p.chest[1] = 0; p.neck[1] = 0; p.head[1] = 0;
    }
    return p;
  };
}
/**
 * The knife version of a clip: the rifle on his back, the knife in the right hand (low at his side
 * standing and walking, pumping when he runs, forward on guard crouched), the left hand free.
 * A hand the clip itself uses (a throw, a signal) keeps doing that.
 */
function knifeAs(name, base) {
  return (t, u) => {
    const p = base(t, u);
    const s = sin(TAU * u);
    const K = knifeStance(pose0(), TAU * u);
    let R = [-0.21, 1.0, 0.16], L = FREE_L, pr = [-0.6, -0.3, -1], pl = [0.4, -0.2, -1], kd = [0, 0.2, 1], ke = [0.1, -1, 0.2];
    if (name === 'walk') {
      R = [-0.21, 1.01, 0.16 - 0.08 * s];
      L = [0.25, 0.98, 0.07 + 0.14 * s];
    } else if (name === 'run') {
      R = [-0.24, 1.12 + 0.1 * mx0(-s) + 0.04 * mx0(s), 0.06 - 0.22 * s];
      L = [0.25, 1.14 + 0.1 * mx0(s) + 0.04 * mx0(-s), 0.04 + 0.25 * s];
      pr = [-1, -0.2, -1]; pl = [1, -0.2, -1]; kd = [0, 0.6, 1];
    } else if (name === 'crouch' || name === 'jump') {
      R = K.rT; L = K.lT; pr = K.rPole; pl = K.lPole; kd = K.kDir; ke = K.kEdge;
    } else if (PRONE[name]) {
      R = [-0.2, 1.78 + 0.08 * s, 0.13]; L = [0.2, 1.78 - 0.08 * s, 0.13];
      pr = [-1, 0, 0.6]; pl = [1, 0, 0.6]; kd = [0, 1, -0.2]; ke = [0, 0, 1];
    }
    const blend = (cur, def, g) => (g >= 1 ? def : lerpA(cur, def, g));
    p.rT = blend(p.rT, R, p.rG); p.lT = blend(p.lT, L, p.lG);
    if (p.rG > 0.5) p.rPole = pr;
    if (p.lG > 0.5) p.lPole = pl;
    p.kW = p.rG; p.kDir = kd; p.kEdge = ke;
    p.rG = 0; p.lG = 0; p.rH = 0; p.lH = 0; p.lMag = 0; p.mag = 0;
    p.aim = 0; p.cw = 0; p.sling = 0; p.sling2 = 1;
    return p;
  };
}
/* ---------- weapon handling (ai/weapons.js): each weapon's grips, carry, aim and firing ---------- */
/**
 * How each weapon is held, on top of the rifle's clips (a profile in ai/weapons.js HANDLING says
 * the same in words, with what it allows):
 *  - lGo / rGo: where the hands grip it, rifle-local offsets from the rifle's grips (x along the
 *    barrel, y up): the shotgun's pump, the machine gun's handguard top, the pistol's left hand
 *    cupping the right on the grip;
 *  - carry: the weapon moved (wOff, chest space) and turned (wRot) while he is not aiming (low
 *    ready, hip carry, compressed ready);
 *  - aim: aOff (the aimed weapon moved: the pistol out at arm's length, the flame gun at the hip),
 *    aPitch (the muzzle raised), square (0..1: how far the bladed rifle stance turns square to
 *    the target: the pistol's isosceles), lean (weight forward over the front foot), wide (feet);
 *  - oneHand: clips where only the right hand holds it (the pistol on the move);
 *  - muzzle: where the muzzle is along the barrel (m, rifle-local x: the flash).
 * The rifle and the carbine are the clips as they are (null).
 *
 * Each from its rig file (FEAT-271, WP-ARMS2: "nothing hard-coded"): public/examples/rigs/firearms.rig.json, each firearm's
 * tuning group 'hold' (GUN_HOLD: grip and fore, the hands' points on it, rifle-local; muzzle, flash, lamp; carryOff,
 * carryRot; aOff, aPitch, square, lean, wide; oneHand: the clips' names; oneHandAim), the flame gun's its rig flameGun
 * there. lGo / rGo are those points less the rifle's own (the clips are made on the rifle's grips: P.fgp, P.pg).
 */
/** Which rig each firearm kind's hold is in (the flame gun: 'torch' as ai/weapons.js names it). */
const GUN_RIGS = { rifle: 'firearms#rifle', carbine: 'firearms#carbine', shotgun: 'firearms#shotgun', mg: 'firearms#mg', marksman: 'firearms#marksman', pistol: 'firearms#pistol', torch: 'firearms#flameGun' };
/** Each firearm's hold, its rig file's (live: the Rig's edit plays in gunPoints; the clips are baked from it once). */
export const GUN_HOLD = Object.fromEntries(Object.entries(GUN_RIGS).map(([k, ref]) => [k, tuned(ref, { grip: P.pg.c.slice(), fore: P.fgp.c.slice(), muzzle: 1.03 }, { group: 'hold' })]));
/** A hold as the clips' style (null: held as the rifle's clips are). */
export function holdStyle(H) {
  const S = {};
  const off = (a, b) => {
    const d = a.map((v, i) => v - b[i]);
    return d.some((v) => Math.abs(v) > 1e-9) ? d : null;
  };
  const l = off(H.fore, P.fgp.c), r = off(H.grip, P.pg.c);
  if (l) S.lGo = l;
  if (r) S.rGo = r;
  if (H.carryOff || H.carryRot) S.carry = { wOff: (H.carryOff ?? [0, 0, 0]).slice(), wRot: (H.carryRot ?? [0, 0, 0]).slice() };
  for (const k of ['aOff', 'aPitch', 'square', 'lean', 'wide']) if (H[k] != null) S[k] = H[k];
  if (H.oneHand?.length) S.oneHand = Object.fromEntries(H.oneHand.map((n) => [n, 1]));
  if (H.oneHandAim) S.oneHandAim = H.oneHandAim;
  if (!Object.keys(S).length) return null;
  S.muzzle = H.muzzle;
  return S;
}
export const WEAPON_STYLE = Object.fromEntries(Object.keys(GUN_RIGS).map((k) => [k, holdStyle(GUN_HOLD[k])]));
/** Where along a firearm (rifle-local x) its muzzle, its flash and its weapon light are: its hold's. */
export const gunAlong = (kind, what = 'muzzle') => {
  const H = GUN_HOLD[kind] ?? GUN_HOLD.rifle;
  return what === 'muzzle' ? H.muzzle : what === 'flash' ? H.flash ?? H.muzzle : H.lamp ?? H.muzzle - 0.27;
};
const addA = (a, b, k = 1) => a.map((v, i) => v + b[i] * k);
/** A clip pose fn held the way weapon S says. */
function styled(S, name, base) {
  return (t, u) => {
    const p = base(t, u);
    const a = p.aim;
    if (S.lGo) p.lGo = addA(p.lGo, S.lGo);
    if (S.rGo) p.rGo = addA(p.rGo, S.rGo);
    if (S.oneHand?.[name] && a < 0.5) {
      // on the move: the pistol in the right hand only, the left arm swinging free
      const s = Math.sin(TAU * u);
      p.lT = lerpA(p.lT, [0.25, name === 'run' ? 1.14 + 0.1 * mx0(s) : 0.98, 0.07 + (name === 'run' ? 0.25 : 0.14) * s], p.lG);
      p.lPole = [1, -0.2, -1];
      p.lG = 0; p.lH = 0;
    }
    if (S.oneHandAim?.[name] && a > 0.5) {
      p.lT = S.oneHandAim[name].slice();
      p.lPole = [1, -0.5, -0.4];
      p.lG = 0; p.lH = 0;
    }
    const c = (1 - a) * (1 - p.cw) * (1 - p.sling) * (1 - p.sling2) * Math.max(p.rG, p.lG);
    if (S.carry && c > 0) {
      p.wOff = addA(p.wOff, S.carry.wOff, c);
      p.wRot = addA(p.wRot, S.carry.wRot, c);
    }
    if (a > 0) {
      if (S.aOff) p.aOff = addA(p.aOff, S.aOff);
      p.aPitch += S.aPitch ?? 0;
      if (S.square) {
        // square to the target: the twist of the bladed stance taken out, the aim turned with it
        const q = S.square * a;
        p.spine[1] += 0.35 * q; p.chest[1] += 0.45 * q; p.neck[1] -= 0.2 * q; p.head[1] -= 0.58 * q;
        p.aYaw -= AIM_YAW * S.square;
      }
      if (S.lean) {
        // (the muzzle kept on the target as the body leans over it)
        p.spine[0] += 0.5 * S.lean * a; p.chest[0] += S.lean * a; p.head[0] -= 1.2 * S.lean * a; p.aPitch += 1.5 * S.lean;
      }
    }
    if (S.wide && p.cw < 0.5 && Math.abs(p.hips[0]) < 0.5) {
      p.thighR[2] -= S.wide; p.thighL[2] += S.wide;
    }
    return p;
  };
}
/** Shells into the shotgun's tube one at a time: the left hand from the pouch on the belt to the loading port, four times. */
const SHELL_POUCH = [0.17, 1.0, 0.15];
export const SHOTGUN_RELOAD = 3.9;
function shotgunReload(t) {
  const p = stance(pose0());
  const e = env(t, 0, 0.35, SHOTGUN_RELOAD - 0.4, SHOTGUN_RELOAD);
  // turned on its side, the port up, the butt under the arm
  p.wOff = [0.03 * e, 0.07 * e, 0.07 * e]; p.wRot = [-0.15 * e, 0.2 * e, 0.85 * e];
  p.head = [0.32 * e, 0.22 * e, 0];
  // the hand: pump -> pouch -> port (a shell pushed in) -> pouch ... -> pump
  const port = [-0.21, -0.035, 0.0];
  const k = (t - 0.4) / 0.75;
  let g = 1, go = [0, 0, 0];
  if (k >= 0 && k < 4) {
    const f = k % 1;
    g = 1 - env(f, 0.0, 0.3, 0.45, 0.8); // off to the pouch and back
    go = k < 0.3 ? lerpA([0, 0, 0], port, sm01(k / 0.3)) : port.slice();
    if (f > 0.8) go = addA(port, [0.05 * env(f, 0.8, 0.9, 0.92, 1), 0, 0]); // pushing the shell home
  } else if (k >= 4) go = lerpA(port, [0, 0, 0], sm01((k - 4) / 0.4));
  p.lG = g; p.lH = 1; p.lGo = go;
  p.lT = SHELL_POUCH.slice(); p.lPole = [1, -0.8, 0];
  return p;
}
/** The pistol's magazine change: pulled in, the empty one dropped, a new one from the belt into the grip. */
export const PISTOL_RELOAD = 1.8;
function pistolReload(t) {
  const p = stance(pose0());
  const e = env(t, 0, 0.25, PISTOL_RELOAD - 0.3, PISTOL_RELOAD);
  p.wRot = [-0.25 * e, 0.1 * e, 0.35 * e]; p.wOff = [0.05 * e, 0.06 * e, 0.0];
  p.head = [0.3 * e, 0.15 * e, 0];
  const off = env(t, 0.25, 0.5, 0.85, 1.15); // the left hand away to the belt
  const seat = env(t, 1.0, 1.15, 1.25, 1.45); // the magazine pushed up into the grip
  p.lG = 1 - off; p.lH = 1;
  p.lGo = addA([0, 0, 0], [-0.3, -0.12, 0], seat);
  p.lT = [0.16, 1.03, 0.14]; p.lPole = [1, -0.8, 0];
  return p;
}
const RELOAD_AS = { shotgun: [SHOTGUN_RELOAD, shotgunReload], pistol: [PISTOL_RELOAD, pistolReload] };
/** Clips a weapon's style leaves alone (they place the weapons themselves, or hold none). */
const NO_STYLE = { ...CASUALTY, ...MELEE_CLIP, clothSlash: 1, pickupOne: 1, dropPack: 1, deployDrone: 1, droneControl: 1, droneScout: 1, deskSit: 1, swim: 1, pickup: 1, drawSecondary: 1, holsterRifle: 1, drawRifle: 1, holsterSecondary: 1, drawKnife: 1, sheathKnife: 1, knifeReady: 1, stab: 1, pistolHold: 1, swordGuard: 1, swordCut: 1, swordThrust: 1, rappel: 1, rappelHold: 1, placeBreaker: 1, windowSwing: 1, rappelStart: 1, rappelEnd: 1, fastRope: 1, zipline: 1, zipHand: 1, ropeFall: 1, die: 1 };
Object.assign(NO_STYLE, RETREAT, ROPE_DRILL);
/**
 * The pistol as a sidearm (a holster on the right thigh, ai/loadout.js sidearm 'pistol'): drawn
 * (the right hand down to the holster, the pistol up out of it and pushed out, the left hand
 * meeting it in a two-handed grip) and put back, held the pistol's way throughout. The long gun
 * is slung on the back first (holsterRifle) and taken again after (drawRifle): switchWeapon.
 */
export const PISTOL_DRAW_T = 0.9;
function pistolDraw(u) {
  return styled(WEAPON_STYLE.pistol, 'drawPistol', (t) => hipHolster('pistol', 1 - t))(u, u);
}
/**
 * In the water (ai/swim.js): treading water (upright, head out, the hands sculling, the legs
 * cycling), struggling (a heavy load dragging him: arms beating the surface, the head thrown back)
 * and drowning (gone under: limp, arms drifting up, sinking). The weapon slung on the back.
 */
function waterPose(p) {
  p.sling = 1; p.lG = 0; p.rG = 0; p.lH = 0; p.rH = 0;
  p.lPole = [1, -0.3, -0.5]; p.rPole = [-1, -0.3, -0.5];
  return p;
}
const WATER_CLIPS = {
  treadWater: [2.0, (t, u) => {
    const p = waterPose(pose0()), f = TAU * u;
    p.hipsPos = [0, 0.02 * sin(2 * f), 0]; p.spine = [0.12, 0, 0]; p.head = [-0.15, 0, 0];
    // the hands sculling just under the surface (figure ~1.25 m: the chest), in and out
    p.lT = [0.32 + 0.12 * sin(f), 1.22, 0.2 + 0.06 * cos(f)]; p.rT = [-0.32 - 0.12 * sin(f), 1.22, 0.2 + 0.06 * cos(f)];
    // an eggbeater kick: the knees up, the shins turning
    p.thighR = [-0.6 + 0.2 * sin(f), 0, -0.25]; p.thighL = [-0.6 - 0.2 * sin(f), 0, 0.25];
    p.shinR = [1.0 + 0.4 * sin(f + 1), 0, 0]; p.shinL = [1.0 - 0.4 * sin(f + 1), 0, 0];
    p.footR = [0.4, 0, 0]; p.footL = [0.4, 0, 0];
    return p;
  }],
  swimStruggle: [1.1, (t, u) => {
    const p = waterPose(pose0()), f = TAU * u;
    p.hipsPos = [0, -0.06 + 0.06 * sin(2 * f), 0]; p.spine = [0.25, 0, 0]; p.neck = [-0.35, 0, 0]; p.head = [-0.45 + 0.1 * sin(2 * f), 0.15 * sin(f), 0];
    // the arms beating down on the water, out of step
    p.lT = [0.4, 1.35 + 0.28 * mx0(sin(f)), 0.25 + 0.1 * cos(f)]; p.rT = [-0.4, 1.35 + 0.28 * mx0(sin(f + 2.2)), 0.25 + 0.1 * cos(f + 2.2)];
    p.thighR = [-0.4 + 0.45 * sin(2 * f), 0, -0.1]; p.thighL = [-0.4 - 0.45 * sin(2 * f), 0, 0.1];
    p.shinR = [0.7 + 0.5 * sin(2 * f + 1), 0, 0]; p.shinL = [0.7 - 0.5 * sin(2 * f + 1), 0, 0];
    return p;
  }],
  drown: [3.0, (t, u) => {
    const p = waterPose(pose0()), f = TAU * u;
    const g = sm01(t / 1.5);
    p.hipsPos = [0, -0.05 * g, 0]; p.spine = [-0.2 * g, 0, 0.05 * sin(f)]; p.neck = [-0.3 * g, 0, 0]; p.head = [-0.5 * g, 0.1 * sin(f), 0];
    p.lT = lerpA([0.4, 1.4, 0.25], [0.35, 1.85, 0.05], g); p.rT = lerpA([-0.4, 1.4, 0.25], [-0.32, 1.8, 0.0], g);
    p.thighR = [-0.35 * g, 0, -0.08]; p.thighL = [-0.25 * g, 0, 0.08]; p.shinR = [0.6 * g, 0, 0]; p.shinL = [0.5 * g, 0, 0]; p.footR = [0.5 * g, 0, 0]; p.footL = [0.5 * g, 0, 0];
    return p;
  }],
};
Object.assign(CLIPS, WATER_CLIPS, {
  drawPistol: [PISTOL_DRAW_T, (t) => pistolDraw(t / PISTOL_DRAW_T)],
  holsterPistol: [PUT_T, (t) => pistolDraw(1 - t / PUT_T)],
});
export const WATER = { swim: 1, treadWater: 1, swimStruggle: 1, drown: 1 };
Object.assign(ONCE, { drawPistol: 1, holsterPistol: 1 });
Object.assign(MOVING, { swimStruggle: 0.25 });
Object.assign(LABELS, { drawPistol: 'Draw pistol (holster)', holsterPistol: 'Holster pistol', treadWater: 'Tread water', swimStruggle: 'Struggling (heavy, in water)', drown: 'Drowning' });
Object.assign(NO_UNARMED, WATER, { drawPistol: 1, holsterPistol: 1 });
Object.assign(NO_STYLE, WATER, { drawPistol: 1, holsterPistol: 1 });
SWITCH_TIME.pistol = PUT_T + PISTOL_DRAW_T;
/**
 * Diving (ai/dive.js), the body along the water as in the swim clip (hand targets in the body's
 * own upright frame: +y ahead of him, +z down): the duck dive (head and arms down, the hips up, a
 * kick), the underwater breaststroke (a long pull down to the thighs, a glide, the arms forward
 * with the knees drawn up, a frog kick, a glide), the fin kick (a slow flutter from the hips, the
 * arms along the body), surfacing (up ahead of him, the arms sweeping down, kicking) and gearing
 * up at the edge (on one knee, hands at the chest and down at the feet: the kit out and on).
 */
const breastArm = (u, s) => pathK([[0, [0.08, 1.95, 0.12]], [0.12, [0.45, 1.72, 0.22]], [0.3, [0.24, 0.98, 0.1]], [0.5, [0.24, 0.98, 0.1]], [0.62, [0.14, 1.35, 0.28]], [0.78, [0.08, 1.95, 0.12]], [1, [0.08, 1.95, 0.12]]], u).map((v, i) => (i === 0 ? s * v : v));
function diveLying(p, pitch = 1.45) {
  waterPose(p);
  p.hips = [pitch, 0, 0]; p.hipsPos = [0, -0.6, 0]; p.neck = [-0.3, 0, 0]; p.head = [-0.6, 0, 0];
  return p;
}
const DIVE_CLIPS = {
  swimUnder: [2.4, (t, u) => {
    const p = diveLying(pose0());
    p.lT = breastArm(u, 1); p.rT = breastArm(u, -1); p.lPole = [1, 0, -0.6]; p.rPole = [-1, 0, -0.6];
    // the frog kick: the knees drawn up and out as the arms go forward, then whipped round and together
    const draw = env(u, 0.5, 0.68, 0.74, 0.86);
    p.thighR = [-0.75 * draw, 0, -0.5 * draw]; p.thighL = [-0.75 * draw, 0, 0.5 * draw];
    p.shinR = [0.1 + 1.6 * draw, 0, 0]; p.shinL = [0.1 + 1.6 * draw, 0, 0];
    p.footR = [0.6 - 0.9 * draw, 0, 0]; p.footL = [0.6 - 0.9 * draw, 0, 0];
    p.hipsPos = [0, -0.6 + 0.04 * draw, 0];
    return p;
  }],
  finKick: [1.5, (t, u) => {
    const p = diveLying(pose0()), f = TAU * u;
    // the arms along his body (the hands by the thighs), a slow, long flutter kick from the hips
    p.lT = [0.24, 1.0, 0.12]; p.rT = [-0.24, 1.0, 0.12]; p.lPole = [1, 0, 0.3]; p.rPole = [-1, 0, 0.3];
    p.thighR = [0.32 * sin(f), 0, -0.04]; p.thighL = [-0.32 * sin(f), 0, 0.04];
    p.shinR = [0.25 + 0.22 * sin(f + 0.9), 0, 0]; p.shinL = [0.25 - 0.22 * sin(f + 0.9), 0, 0];
    p.footR = [0.95, 0, 0]; p.footL = [0.95, 0, 0];
    p.spine = [0.03 * sin(f), 0, 0];
    return p;
  }],
  duckDive: [1.2, (t, u) => {
    const p = diveLying(pose0(), 2.2), f = TAU * u;
    // head and arms down, the hips up over them, the legs straight up and kicking
    p.head = [-0.15, 0, 0]; p.neck = [-0.1, 0, 0];
    p.lT = [0.1, 1.95, 0.2 + 0.08 * sin(f)]; p.rT = [-0.1, 1.95, 0.2 + 0.08 * sin(f)];
    p.thighR = [0.15 * sin(f), 0, 0]; p.thighL = [-0.15 * sin(f), 0, 0]; p.shinR = [0.1, 0, 0]; p.shinL = [0.1, 0, 0];
    p.footR = [0.9, 0, 0]; p.footL = [0.9, 0, 0];
    return p;
  }],
  surfacing: [1.2, (t, u) => {
    const p = diveLying(pose0(), 0.75), f = TAU * u;
    // up ahead of him, looking up at the light, the arms sweeping down, a kick
    p.head = [-0.55, 0, 0]; p.neck = [-0.3, 0, 0];
    const a = 0.5 + 0.5 * sin(f);
    p.lT = lerpA([0.35, 1.7, 0.25], [0.3, 1.15, 0.15], a); p.rT = lerpA([-0.35, 1.7, 0.25], [-0.3, 1.15, 0.15], a);
    p.thighR = [-0.25 + 0.3 * sin(f), 0, -0.05]; p.thighL = [-0.25 - 0.3 * sin(f), 0, 0.05];
    p.shinR = [0.5 + 0.3 * sin(f + 1), 0, 0]; p.shinL = [0.5 - 0.3 * sin(f + 1), 0, 0]; p.footR = [0.7, 0, 0]; p.footL = [0.7, 0, 0];
    return p;
  }],
  gearUp: [4.0, (t, u) => {
    const p = kneelLegs(waterPose(pose0())), f = TAU * u;
    // on one knee by the water: the hands at the chest (the set's harness, the mouthpiece), then down at the left foot (a fin)
    const low = env(u, 0.45, 0.55, 0.85, 0.95);
    p.spine = [0.15 + 0.45 * low, 0, 0]; p.head = [0.15 + 0.2 * low, 0, 0];
    p.lT = lerpA([0.12, 1.3 + 0.03 * sin(2 * f), 0.24], [0.14, 0.42, 0.42], low);
    p.rT = lerpA([-0.12, 1.32 - 0.03 * sin(2 * f), 0.24], [0.04, 0.45, 0.45], low);
    p.lPole = [1, -0.5, 0]; p.rPole = [-1, -0.5, 0];
    return p;
  }],
};
Object.assign(CLIPS, DIVE_CLIPS);
Object.assign(WATER, { swimUnder: 1, finKick: 1, duckDive: 1, surfacing: 1 });
/** The diving clips (ai/dive.js), gearing up at the edge with them. */
export const DIVE = { swimUnder: 1, finKick: 1, duckDive: 1, surfacing: 1, gearUp: 1 };
Object.assign(MOVING, { swimUnder: 0.5, finKick: 0.8 });
Object.assign(LABELS, { swimUnder: 'Swim under water (breaststroke, frog kick)', finKick: 'Fin kick (under water)', duckDive: 'Duck dive', surfacing: 'Surfacing', gearUp: 'Gear up (diving kit, at the edge)' });
Object.assign(NO_UNARMED, DIVE);
Object.assign(NO_STYLE, DIVE);
// in a boat (boatClipPose): at work the weapon is slung, as at a desk; seated, up with it, as kneeling
Object.assign(NO_UNARMED, BOAT_WORK);
Object.assign(NO_STYLE, BOAT_WORK);
Object.assign(NO_UNARMED, CAR_WORK);
Object.assign(NO_STYLE, CAR_WORK);
Object.assign(LABELS, { carDrive: 'Driving (car)', carSit: 'Passenger (car)', carEnter: 'Get in (open the door, sit)', carDoorClose: 'Pull the door shut', carExit: 'Get out (open the door, out, shut it)', carStep: 'Into or out of a car step by step (under the IK)', tankHatch: 'Tank commander in his hatch', castSpell: 'Cast a spell (the staff thrust out)', castSky: 'Cast to the sky (weather, the day)' });
// on two wheels (bikeClipPose): riding, a foot down, pedalling, a wheelie, on the pegs, getting on,
// the vault onto a moving bike, falling off; one-handed fire from the saddle
Object.assign(NO_UNARMED, BIKE_WORK);
Object.assign(NO_STYLE, BIKE_WORK);
Object.assign(ONCE, { bikeFall: 1 });
Object.assign(AIMING, { bikeAim: 1, bikeShoot: 1 });
Object.assign(LABELS, { bikeMount: 'Get on (a leg over)', bikeRide: 'Riding (motorcycle, bicycle)', bikeFootDown: 'Stopped: a foot down', bikePedal: 'Pedalling (bicycle)', bikeWheelie: 'Wheelie', bikeStand: 'Standing on the pegs (rough ground, jumps)', bikeVault: 'Vault onto a moving bike', bikeFall: 'Falling off', bikeAim: 'Aim one-handed from the saddle', bikeShoot: 'Fire from the saddle' });
Object.assign(AIMING, { sitAim: 1, sitShoot: 1 });
Object.assign(LABELS, { boatRow: 'Rowing (boat)', boatPaddle: 'Paddling (canoe)', boatHelm: 'At the helm (boat)', boatHike: 'Hiking out (dinghy)', boatSit: 'Sitting (boat)', sitAim: 'Seated aim', sitShoot: 'Seated fire' });
const STYLE_CACHE = new Map();
/**
 * The clips for weapon kind (ai/weapons.js), baked once and shared: the armed clips held its way
 * (its own reload). {} for the rifle and the carbine (the clips as they are).
 */
export function weaponClips(kind) {
  const S = WEAPON_STYLE[kind];
  if (!S) return {};
  if (STYLE_CACHE.has(kind)) return STYLE_CACHE.get(kind);
  const c = {};
  // (each clip baked when first read, then kept: all of them at once were ~0.45 s in the frame the
  // first man holding the kind was made, after a group was placed; a man plays a few; PLAN3 GL, ENG-81)
  const lazy = (k, make) =>
    Object.defineProperty(c, k, {
      enumerable: true,
      configurable: true,
      get() {
        const v = make();
        Object.defineProperty(c, k, { value: v, enumerable: true, configurable: true, writable: true });
        return v;
      },
    });
  for (const k in CLIPS) {
    if (NO_STYLE[k] || SHOOT[k]) continue;
    const [dur, fn] = k === 'reload' && RELOAD_AS[kind] ? RELOAD_AS[kind] : CLIPS[k];
    lazy(k, () => makeClip(k, dur, styled(S, k, fn)));
  }
  // put away to (and drawn from) a holster on the hip or a clip at the side, not the back
  if (HIP_SLOT[kind]) {
    lazy('holsterRifle', () => makeClip('holsterRifle', PUT_T, styled(S, 'holsterRifle', (t) => hipHolster(kind, t / PUT_T))));
    lazy('drawRifle', () => makeClip('drawRifle', DRAW_T.rifle, styled(S, 'drawRifle', (t) => hipHolster(kind, 1 - t / DRAW_T.rifle))));
  }
  STYLE_CACHE.set(kind, c);
  return c;
}
/** The firing clips for a recoil R held as weapon kind: shootClips styled. */
function weaponShootClips(R, control, kind) {
  const C = shootClips(R, control);
  const S = WEAPON_STYLE[kind];
  return Object.fromEntries(Object.keys(C).map((n) => [n, makeClip(n, C[n][0], S ? styled(S, n, C[n][1]) : C[n][1])]));
}
const SHOOT = { shoot: 1, crouchShoot: 1, kneelShoot: 1, proneShoot: 1 };
/** The pose of clip name at t (s) held as weapon kind, unbaked (to check: solve() it). */
export function weaponPose(kind, name, t = 0) {
  const S = WEAPON_STYLE[kind];
  const [dur, fn] = name === 'reload' && RELOAD_AS[kind] ? RELOAD_AS[kind] : SHOOT[name] ? shootClips(recoilSpec(GUN_OF[kind] ?? 'rifle'))[name] : CLIPS[name];
  return (S && !NO_STYLE[name] ? styled(S, name, fn) : fn)(t, t / dur);
}
let CLIP_CACHE = null;
/**
 * The clips (each baked once): armed ones by name, unarmed ones as name + '_u', knife ones as name + '_k', the sword's
 * (moving) as name + '_s'. Every name is there from the start; each clip is baked when it is first read (WP-SCULPTCACHE,
 * FEAT-453: all of them, ~1300, were seconds of the page's thread before the first figure showed; a figure plays a few),
 * then kept: the same clip every read after.
 */
export function operatorClips() {
  if (CLIP_CACHE) return CLIP_CACHE;
  const c = {};
  const lazy = (k, make) =>
    Object.defineProperty(c, k, {
      enumerable: true,
      configurable: true,
      get() {
        const t0 = nowMs();
        const v = make();
        loadStat('clips', nowMs() - t0);
        BASE_CLIPS.add(v);
        Object.defineProperty(c, k, { value: v, enumerable: true, configurable: true, writable: true });
        return v;
      },
      set(v) {
        Object.defineProperty(c, k, { value: v, enumerable: true, configurable: true, writable: true });
      },
    });
  for (const k in CLIPS) {
    lazy(k, () => makeClip(k, CLIPS[k][0], CLIPS[k][1]));
    if (k === 'swim') lazy('swim_u', () => c.swim);
    else if (!UNARMED_AS[k] && !NO_UNARMED[k]) lazy(k + '_u', () => makeClip(k + '_u', CLIPS[k][0], unarm(k, CLIPS[k][1])));
    if (!KNIFE_AS[k] && !NO_UNARMED[k]) lazy(k + '_k', () => makeClip(k + '_k', CLIPS[k][0], knifeAs(k, CLIPS[k][1])));
    if (SWORD_MOVES[k]) lazy(k + '_s', () => makeClip(k + '_s', CLIPS[k][0], swordAs(k, CLIPS[k][1])));
  }
  CLIP_CACHE = c;
  return c;
}
/**
 * A clip as the animation editor shows it (rig/animEditor.js): its own duration (s), whether it
 * loops, and what its hands and feet hold (the IK ends it uses: a hand on the weapon, on a target
 * such as the wheel or a hold, or free; the feet on the ground, the pedals or pegs, the footwell).
 */
/** A built-in clip's key pose at phase u (its pose's channels: Euler arrays per bone; null: no such clip). */
export function clipPose(name, u) {
  const c = CLIPS[name];
  if (!c) return null;
  try {
    return c[1](c[0] * u, u);
  } catch {
    return null;
  }
}
export function clipInfo(name) {
  const c = CLIPS[name];
  if (!c) return null;
  const [duration, fn] = c;
  const uses = { handL: 'free', handR: 'free', footL: 'on the ground', footR: 'on the ground' };
  let p = null;
  try {
    p = fn(duration * 0.5, 0.5);
  } catch {
    p = null;
  }
  if (p) for (const s of ['L', 'R']) {
    const l = s.toLowerCase();
    uses['hand' + s] = p[l + 'W'] > 0.5 ? 'on a target: the wheel, a hold, a handle' : p[l + 'G'] > 0.5 && !p.sling && !p.sling2 ? 'on the weapon' : 'free';
  }
  const feet = /^bike/.test(name) ? 'on the pegs or pedals' : CAR_WORK[name] ? 'in the footwell' : WATER[name] || DIVE[name] ? 'free, in the water' : /^(rappel|fastRope|zip|climb)/.test(name) ? 'on the wall or rope' : 'on the ground';
  uses.footL = uses.footR = feet;
  return { duration, loops: !ONCE[name], uses, label: LABELS[name] ?? name };
}

/* ================= hit zones ================= */
export const ZONES = [
  { k: 'head', label: 'Head', bone: 'head', a: [0, 1.52, 0.01], b: [0, 1.79, 0], r: 0.12, mult: 4, color: '#e0604a', sim: 'head' },
  { k: 'torso', label: 'Torso', bone: 'chest', a: [0, 1.12, 0], b: [0, 1.5, 0], r: 0.21, mult: 1, color: '#e7c35a', sim: 'torso' },
  { k: 'pelvis', label: 'Pelvis', bone: 'hips', a: [0, 0.84, 0], b: [0, 1.12, 0], r: 0.18, mult: 1, color: '#e7c35a', sim: 'torso' },
  { k: 'upperArmR', label: 'Upper arm R', bone: 'upperArmR', a: P.SR, b: SC.ARMS[0].E, r: 0.068, mult: 0.6, color: '#5aa9e6', sim: 'armR' },
  { k: 'foreArmR', label: 'Forearm R', bone: 'foreArmR', a: SC.ARMS[0].E, b: P.WR, r: 0.058, mult: 0.6, color: '#5aa9e6', sim: 'armR' },
  { k: 'upperArmL', label: 'Upper arm L', bone: 'upperArmL', a: P.SL, b: SC.ARMS[1].E, r: 0.068, mult: 0.6, color: '#5aa9e6', sim: 'armL' },
  { k: 'foreArmL', label: 'Forearm L', bone: 'foreArmL', a: SC.ARMS[1].E, b: P.WL, r: 0.058, mult: 0.6, color: '#5aa9e6', sim: 'armL' },
  { k: 'thighR', label: 'Thigh R', bone: 'thighR', a: [-0.1, 0.95, 0], b: [-0.115, 0.52, 0.045], r: 0.095, mult: 0.7, color: '#7cc46a', sim: 'legR' },
  { k: 'shinR', label: 'Shin R', bone: 'shinR', a: [-0.115, 0.52, 0.045], b: [-0.125, 0.06, 0.02], r: 0.075, mult: 0.6, color: '#7cc46a', sim: 'legR' },
  { k: 'thighL', label: 'Thigh L', bone: 'thighL', a: [0.1, 0.95, 0], b: [0.115, 0.52, 0.045], r: 0.095, mult: 0.7, color: '#7cc46a', sim: 'legL' },
  { k: 'shinL', label: 'Shin L', bone: 'shinL', a: [0.115, 0.52, 0.045], b: [0.125, 0.06, 0.02], r: 0.075, mult: 0.6, color: '#7cc46a', sim: 'legL' },
];
ZONES.forEach((z) => {
  z.len = 1;
  z.fill = new THREE.MeshBasicMaterial({ color: z.color, transparent: true, opacity: 0.2, depthWrite: false, visible: false });
  z.wire = new THREE.LineBasicMaterial({ color: z.color, transparent: true, opacity: 0.9, visible: false });
});
const ZGEO = new THREE.CylinderGeometry(1, 1, 1, 16, 1);
const ZWIRE = (() => {
  const pts = [];
  const ring = (y) => {
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TAU, b = ((i + 1) / 24) * TAU;
      pts.push(cos(a), y, sin(a), cos(b), y, sin(b));
    }
  };
  ring(-0.5);
  ring(0.5);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU;
    pts.push(cos(a), -0.5, sin(a), cos(a), 0.5, sin(a));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return g;
})();
/**
 * The hit zones shown on every figure (the Rig's Hit zones section) or not. They sit mostly inside
 * the body, so they are drawn over it (no depth test: an x-ray of them, else the skin hid them and
 * they "did not show"); the one picked (its index in ZONES) brighter than the rest.
 */
export function showZones(v, pick = -1) {
  ZONES.forEach((z, i) => {
    z.fill.visible = v;
    z.wire.visible = v;
    z.fill.depthTest = z.wire.depthTest = false;
    z.fill.opacity = i === pick ? 0.5 : 0.16;
    z.wire.opacity = i === pick ? 1 : 0.55;
  });
}
/**
 * A person's hit zones as meshes on his bones (FEAT-317): one see-through capsule per zone of ZONES (its wire inside
 * it), each on its bone (bones: name → Object3D), drawn over his body while showZones(true). OperatorFigure's own.
 */
export function figureZoneMeshes(bones, figure = null) {
  return ZONES.filter((z) => bones?.[z.bone]).map((z) => {
    const m = new THREE.Mesh(ZGEO, z.fill);
    m.name = 'zone.' + z.k;
    m.userData = { figure, zone: z };
    m.renderOrder = 5;
    m.frustumCulled = false;
    const l = new THREE.LineSegments(ZWIRE, z.wire);
    l.renderOrder = 6;
    l.frustumCulled = false;
    m.add(l);
    placeZone(m, z);
    bones[z.bone].add(m);
    return m;
  });
}
export function placeZone(m, z) {
  const a = V3(z.a), b = V3(z.b), mid = a.clone().add(b).multiplyScalar(0.5);
  m.position.copy(mid).sub(REST[z.bone]);
  m.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize());
  m.scale.set(z.r, a.distanceTo(b) * z.len, z.r);
}

/* ================= assets: sculpt every part (in workers), skin, split ================= */
// (his helmet and pack are 📦 library objects now, their files his sculpt's: operator/wornGear.js; sculpted only when
// those files can't be read, WORN_SCULPT)
const PARTS = ['person', 'carrier', 'legs', 'face', 'hands', 'gun', 'mag'];
const WORN_SCULPT = ['pack', 'helmet'];
export const LOD = {
  full: { person: 0.0045, carrier: 0.0045, legs: 0.005, face: 0.0021, hands: 0.0026, handsBare: 0.0016, pack: 0.0045, helmet: 0.0021, gun: 0.0026, mag: 0.0022 },
  game: { person: 0.006, carrier: 0.006, legs: 0.0065, face: 0.003, hands: 0.0035, handsBare: 0.0024, pack: 0.006, helmet: 0.003, gun: 0.0035, mag: 0.003 },
  far: { person: 0.009, carrier: 0.009, legs: 0.009, face: 0.0045, hands: 0.005, handsBare: 0.0036, pack: 0.009, helmet: 0.0045, gun: 0.005, mag: 0.0045 },
  // what a figure wears beyond a few metres (and what every figure's shadow is cast with):
  // about a fifteenth of the triangles of 'game'
  low: { person: 0.021, carrier: 0.021, legs: 0.022, face: 0.0095, hands: 0.011, handsBare: 0.009, pack: 0.021, helmet: 0.0095, gun: 0.011, mag: 0.01 },
};
/** Beyond this (m from the camera) a figure shows its 'low' meshes (setDetail). */
export const NEAR_DETAIL = 6;
const cache = {};
/** Overridable: how to create a sculpt worker (the single-file build inlines it). */
export const workerFactory = { make: () => new Worker(new URL('./sculpt.worker.js', import.meta.url), { type: 'module' }) };
// (the operator's sculpt: a worker of the page's pool, its own protocol and watchdog; not the scene's, its assets are kept)
workers.kind('operatorSculpt', { make: () => workerFactory.make(), scene: false });

/**
 * Sculpts and assembles the operator's geometry once per level of detail.
 * onProgress(part, 0..1). Resolves to the assets OperatorFigure is built from. Unless distant is
 * false, the 'low' set is sculpted after it and hung on the result as A.lo (figures far from the
 * camera, and every figure's shadow, use it from then on: OperatorFigure.setDetail).
 */
export function loadOperatorAssets({ lod = 'game', onProgress, sync = false, distant = !sync } = {}) {
  if (cache[lod]) return cache[lod];
  if (distant && lod !== 'low' && lod !== 'far') {
    const p = loadOperatorAssets({ lod, onProgress, sync, distant: false });
    return (cache[lod] = p.then((A) => {
      A.loReady ??= loadOperatorAssets({ lod: 'low', sync, distant: false }).then((lo) => (A.lo = lo));
      return A;
    }));
  }
  // (the body, then all his kit: the same assets loadOperatorBody shows the body of first)
  cache[lod] = stagedAssets(lod, onProgress, sync).body.then((A) => A.loadKit());
  return cache[lod];
}
/**
 * The kit a man can be shown without (WP-RIGFAST, FEAT-372): a unit → the sculpt's parts it is (sculpt.js CHUNKS; the
 * helmet his 📦 library file's). What loadOperatorBody leaves out till it is asked for.
 */
export const KIT_UNITS = { armour: ['carrier'], carbine: ['gun', 'mag'], helmet: ['helmet'] };
/** The body's parts (sculpt.js CHUNKS): what every man shows (the gloved hands too: the bare ones are the sailor's set). */
const BODY_PARTS = ['person', 'legs', 'face', 'hands'];
const staged = {};
/**
 * The operator's assets with the body first (the Rig, FEAT-372: "is all of this required immediately when opening
 * it?"): resolves once his body, legs, face, hands and pack are in (their baked files: files/figureSculpt.js), with
 * the kit units (KIT_UNITS) wanted (kit: their names; [] none, the default all) asked for but not waited on. The rest
 * are empty geometries until A.loadKit(units) (→ Promise of A) fills them in place: a figure built already shows them
 * as they come. A.kitIn(unit): there. The same A loadOperatorAssets resolves to (once its kit is all in). Unless
 * distant is false the 'low' set follows (A.loReady, A.lo), its kit as A's.
 */
export function loadOperatorBody({ lod = 'game', onProgress, sync = false, distant = !sync, kit = Object.keys(KIT_UNITS) } = {}) {
  const S = stagedAssets(lod, onProgress, sync);
  return S.body.then((A) => {
    A.loadKit(kit);
    if (distant && lod !== 'low' && lod !== 'far' && !A.loReady) {
      A.loReady = loadOperatorBody({ lod: 'low', sync, distant: false, kit: [] }).then((lo) => {
        A.lo = lo;
        // (the far set's kit follows the near one's: what is asked for there, here too)
        for (const u of Object.keys(KIT_UNITS)) if (S.units[u]) lo.loadKit([u]);
        return lo;
      });
    }
    return A;
  });
}
function stagedAssets(lod, onProgress, sync) {
  if (staged[lod]) return staged[lod];
  const S = (staged[lod] = { lod, units: {}, A: null });
  S.body = Promise.all([sculptParts(BODY_PARTS, LOD[lod], { onProgress, sync }), wornGearParts(lod, sync, ['pack'])]).then(([R, W]) => {
    const t0 = nowMs();
    const A = Object.assign(assemble({ ...R, ...W }), { lod });
    // (FEAT-494, WP-GARMENTS2: his boots on soles of their own, not black slabs; a coarse hand's fingers read apart)
    soleAsBoot(A.person[1]);
    groovedHands(A.person[3]);
    loadStat('assemble', nowMs() - t0);
    /** His kit units (KIT_UNITS names; none: all) loaded and filled in. → Promise of A. */
    A.loadKit = (units = Object.keys(KIT_UNITS)) =>
      Promise.all([].concat(units).map((u) => {
        if (!KIT_UNITS[u]) return null;
        // (asked for here: the far set's too, once it is there)
        if (!S.units[u]) A.lo?.loadKit?.([u]);
        return (S.units[u] ??= { p: (u === 'helmet' ? wornGearParts(lod, sync, ['helmet']) : sculptParts(KIT_UNITS[u], LOD[lod], { onProgress, sync })).then((R) => (fillKit(A, R), (S.units[u].done = true))) }).p;
      })).then(() => A);
    A.kitIn = (u) => !!S.units[u]?.done;
    return (S.A = A);
  });
  return S;
}
/**
 * His helmet and pack at a spacing (which: those of them): their 📦 library files' level (operator/wornGear.js:
 * kit/headgear/military-helmet, kit/tools/backpack; WP-D), as the sculpt's part data; what hangs on the pack its
 * file's too (packExtras). Files that can't be read: sculpted as before (WORN_SCULPT).
 */
function wornGearParts(lod, sync, which = WORN_SCULPT) {
  return loadWornGear(lod, REST.chest.toArray(), which).then((G) =>
    G ? { ...G, ...(G.pack ? { packExtras: G.pack.extras } : {}), wornFrom: 'file' } : sculptParts(WORN_SCULPT.filter((n) => which.includes(n)), LOD[lod], { sync }),
  );
}

/**
 * The sculpt's watchdog: a worker that has said nothing (no progress, no part) for stallMs (firstMs before
 * its first word: it loads its module first) is given up, and the parts it had not sent back are sculpted
 * again in a new one; after `tries` workers, on the page's own thread. (A worker that died without an
 * error, or a message lost on the way (messageerror), left the figures loading for good: a scene's people
 * stand-ins for minutes.) Time the page itself stood still (a long compile) is not counted against it.
 */
export const SCULPT_WATCH = { stallMs: 30000, firstMs: 60000, tries: 2 };
const sculptState = { pending: new Map(), restarts: 0, onPage: 0, fromFiles: 0, lost: [] };
const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
/**
 * What the sculpt is waiting on (main.js figuresStatus): each part still out (its name@spacing, seconds since
 * it was asked for and since its worker last spoke, how far it is, which try, where: a worker or the page),
 * the workers given up (and why), the parts sculpted on the page, the parts read from their baked files.
 */
export function sculptStatus() {
  const t = nowMs();
  return {
    pending: [...sculptState.pending].map(([k, s]) => ({ part: k, s: Math.round((t - s.t0) / 100) / 10, quiet: Math.round((t - s.last) / 100) / 10, p: Math.round(s.p * 100) / 100, tries: s.tries, where: s.where })),
    restarts: sculptState.restarts,
    onPage: sculptState.onPage,
    fromFiles: sculptState.fromFiles,
    lost: sculptState.lost.slice(-6),
  };
}

/**
 * Sculpt parts (sculpt.js CHUNKS: names) at their spacings (H[name]), in workers (up to four at
 * once) or, where there are none (Node, sync), on the main thread a part at a time. → { name: data }.
 * Watched (SCULPT_WATCH): it always comes back. A part baked to a file of the sculpt's code now is read
 * from it instead (files/figureSculpt.js, scripts/bakeFigureParts.mjs: the same data; WP-RIGFAST,
 * FEAT-372), unless live; then the ones kept in this browser (sculptCache.js); only the rest sculpted.
 */
export function sculptParts(names, H, { onProgress, sync = false, live = false } = {}) {
  return new Promise((resolve) => {
    const results = {};
    const key = (n) => n + '@' + H[n];
    const P = sculptState.pending;
    for (const n of names) P.set(key(n), { t0: nowMs(), last: nowMs(), p: 0, tries: 0, where: 'queued' });
    let finished = false;
    const done = (d, kept = false) => {
      if (finished || !d || results[d.n]) return;
      // (sculpted: kept in this browser for the next visit, operator/sculptCache.js)
      if (!kept) keepPart(key(d.n), d);
      // (its key: what the figure's cache keeps its skin under, operator/figureCache.js)
      d.partKey = key(d.n);
      results[d.n] = d;
      P.delete(key(d.n));
      onProgress?.(d.n, 1);
      if (Object.keys(results).length === names.length) {
        finished = true;
        if (tSculpt != null) loadStat('sculpt', nowMs() - tSculpt);
        // (what an earlier open kept of their build read first, in one go: WP-SCULPTCACHE; WP-SCULPTCACHE2: and the latest
        // entries of the builders on this thread, the ICT head at rest, the close detail's skin, the hair on the ICT head)
        const R = Object.values(results);
        (figureCacheOn() ? sculptId().then(() => Promise.all([warmFigureCache(R.flatMap(derivedSlots)), warmRecent()])) : Promise.resolve()).then(() => resolve(results), () => resolve(results));
      }
    };
    const runSync = (n) => {
      const s = P.get(key(n));
      if (s) s.where = 'page';
      setTimeout(() => {
        if (results[n]) return;
        sculptState.onPage++;
        done(Object.assign({ n }, SC.polygonize(n, null, H[n])));
      }, 0);
    };
    // a worker for a list of parts (its try: the first, or a new one for what an earlier one left)
    const run = (list, tries) => {
      let w = null;
      if (!sync && typeof Worker !== 'undefined' && tries < SCULPT_WATCH.tries) {
        try {
          w = workers.open('operatorSculpt'); // (one of the page's workers, ui/workers.js)
        } catch {
          w = null;
        }
      }
      if (!w) {
        list.forEach(runSync);
        return;
      }
      let last = nowMs(), heard = false, over = false, tick = nowMs();
      const left = () => list.filter((n) => !results[n]);
      const stop = () => {
        over = true;
        clearInterval(watch);
        try {
          w.terminate();
        } catch {
          // (gone already)
        }
      };
      const giveUp = (why) => {
        if (over) return;
        stop();
        const rest = left();
        if (!rest.length) return;
        sculptState.restarts++;
        sculptState.lost.push({ parts: rest.join(','), why, try: tries });
        run(rest, tries + 1);
      };
      const every = Math.max(20, Math.min(1000, SCULPT_WATCH.stallMs / 4));
      const watch = setInterval(() => {
        const t = nowMs();
        // (the page itself stood still since the last look (a compile, a long frame): not the worker's silence)
        if (t - tick > every * 3) last += t - tick - every;
        tick = t;
        if (t - last > (heard ? SCULPT_WATCH.stallMs : SCULPT_WATCH.firstMs)) giveUp(`silent ${Math.round((t - last) / 1000)} s`);
      }, every);
      w.onerror = () => giveUp('an error');
      w.onmessageerror = () => giveUp('a message lost');
      w.onmessage = (e) => {
        if (over) return;
        last = nowMs();
        heard = true;
        const d = e.data;
        const s = d?.n != null ? P.get(key(d.n)) : null;
        if (s) (s.last = last), (s.p = d.t === 'p' ? d.p : 1);
        if (d?.t === 'p') onProgress?.(d.n, d.p);
        else if (d?.t === 'd') {
          done(d);
          if (!left().length) stop();
        }
      };
      for (const n of list) {
        const s = P.get(key(n));
        if (s) (s.where = 'worker'), (s.tries = tries), (s.last = nowMs());
      }
      w.postMessage({ list: list.map((n) => ({ n, h: H[n] })) });
    };
    // the parts kept in this browser from an earlier visit first (none in Node, sync): only the rest sculpted
    let tSculpt = null;
    const start = (todo) => {
      if (!todo.length) return;
      tSculpt = nowMs();
      dealOut(todo);
    };
    // (the baked files first: read, not sculpted; then what this browser kept; the rest sculpted)
    const fromCache = (names) => {
      if (!names.length) return;
      if (sync) return void start(names);
      const t0 = nowMs();
      cachedParts(names.map(key)).then(
        (got) => {
          loadStat('partCache', nowMs() - t0);
          const todo = [];
          names.forEach((n, i) => (got[i] ? done({ ...got[i], n }, true) : todo.push(n)));
          start(todo);
        },
        () => start(names),
      );
    };
    if (live) return void fromCache(names);
    for (const n of names) P.get(key(n)).where = 'file';
    const tFiles = nowMs();
    loadBakedParts(names, H).then(
      (F) => {
        loadStat('files', nowMs() - tFiles);
        const rest = [];
        for (const n of names) {
          if (!F[n]) {
            rest.push(n);
            continue;
          }
          sculptState.fromFiles++;
          delete F[n].meta;
          done(Object.assign(F[n], { n }), true);
        }
        fromCache(rest);
      },
      () => fromCache(names),
    );
    function dealOut(names) {
    const pool = Math.max(1, Math.min(4, names.length, (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 2));
    // each worker its own list, the heaviest parts dealt first to the lightest list: a worker goes
    // from one part to the next by itself (the page's thread, busy building the scene, used to hand
    // out each part as the last came back: the sculpt waited on it)
    const lists = Array.from({ length: pool }, () => ({ w: 0, names: [] }));
    for (const n of names.slice().sort((x, y) => (SCULPT_COST[y] ?? 1) - (SCULPT_COST[x] ?? 1))) {
      const L = lists.reduce((m, l) => (l.w < m.w ? l : m));
      L.names.push(n);
      L.w += SCULPT_COST[n] ?? 1;
    }
    for (const L of lists) if (L.names.length) run(L.names, 0);
    }
  });
}
/** Roughly what each part costs to sculpt (s, one thread: dealing them out evenly). */
const SCULPT_COST = { anat: 3.2, handsBare: 1.1, face: 2.7, faceBare: 2.1, legs: 2, person: 1.8, personBare: 1.7, carrier: 1.4, helmet: 1.3, pack: 1.2, hands: 1.15, gun: 1, mag: 0.15 };

/**
 * The figures' shader compiled before their sculpt is done (it is the same program whatever the
 * geometry): a stand-in of a few triangles with the figure's attributes, given to the view's precompile
 * (render/view.js; in the background where the browser can): a skinned mesh with his body's material
 * and a plain one with his kit's (WP-SHADERCOST2: the programs the game's figures draw with, his body
 * skinned, his rifle, magazine, carbine, helmet and pack plain meshes on his bones: shader.js
 * makeOperatorKitMaterial; it was his body's material on both, a second full program, unskinned, that
 * no figure drew, and his kit's never ahead). Its materials are kept, so the programs stay in the
 * renderer's cache for the figures that follow. Once per page. → the stand-in's group (to compile), or
 * null (done already). (WP-OPCOMPILE3) near: his body's near material skinned (shader.js makeOperatorNearMaterial), not his close
 * one: a scene's figures start on the near program (render/enemies.js near: true), the close one compiled only once someone
 * comes close (render/asyncCompile.js, the near one drawn meanwhile); the pasture's first load compiled the close program
 * (198 s on the lead's D3D) for nobody.
 */
let stub = null;
export function operatorStub({ near = false } = {}) {
  if (stub) return null;
  const geo = () => {
    const g = new THREE.BufferGeometry();
    const n = 3;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 0.01, 0, 0, 0, 0.01, 0]), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
    g.setAttribute('aId', new THREE.BufferAttribute(new Float32Array(n), 1));
    g.setAttribute('aUV', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    g.setAttribute('aAO', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1));
    g.setAttribute('aG', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(n * 4), 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(new Float32Array(n * 4).fill(0.25), 4));
    g.setIndex([0, 1, 2]);
    return g;
  };
  const mat = makeOperatorMaterial();
  const g = new THREE.Group();
  const bone = new THREE.Bone();
  g.add(bone);
  const sk = new THREE.SkinnedMesh(geo(), near ? makeOperatorNearMaterial(mat) : mat);
  sk.castShadow = sk.receiveShadow = true;
  g.add(sk);
  sk.bind(new THREE.Skeleton([bone]));
  const kit = makeOperatorKitMaterial(mat);
  const plain = new THREE.Mesh(geo(), kit);
  plain.castShadow = plain.receiveShadow = true;
  g.add(plain);
  stub = { g, mat, kit };
  return g;
}

/**
 * The seaman's body (src/ai/crews/crew.js, drawn by render/frigateCrew.js): the operator's assets for
 * lod with the bare person and face in place of the soldier's (sculpt.js personBare, faceBare: no
 * shemagh at his neck, no ear defenders, no glasses, no beard: his own ears and eyes, shaven, the
 * shirt open at the neck) and his hands bare (the gloves drawn as skin). Everything else is the
 * operator's (shared, not copied). Its 'low' set follows the operator's (A.lo, once sculpted).
 * The soldier is untouched. Cached per lod. → Promise of assets OperatorFigure is built from.
 */
/** Where setBare gets the bare head and body (the seaman's set at a sculpt level); tests put their own. */
// (setBare takes only his bare person from it: the kit is the operator's own set's, asked for as he shows it)
export const BARE = { load: (lod) => loadSailorAssets({ lod, kit: [] }) };
export function loadSailorAssets({ lod = 'game', sync = false, kit } = {}) {
  const key = 'sailor:' + lod;
  // (kit: the units asked for (KIT_UNITS) not waited on; left out: all, waited on, as before)
  // (his bare hands their own sculpt, FEAT-284 WP-HANDS2: each digit apart on its own bones, not the gloves recoloured)
  if (!cache[key]) {
    const bare = (H) => sculptParts(['personBare', 'faceBare', 'handsBare'], { personBare: H.person, faceBare: H.face, handsBare: H.handsBare }, { sync });
    // (sculpted alongside the operator's parts, not after them: they wait on nothing of his)
    const bareNow = bare(LOD[lod]);
    cache[key] = loadOperatorBody({ lod, sync, kit: [] }).then((A) =>
      bareNow.then((R) => {
        const S = { ...A, person: bareSet(A, R), sailor: true };
        if (A.loReady) S.loReady = A.loReady.then(() => bare(LOD.low)).then((r) => (S.lo = { ...A.lo, person: bareSet(A.lo, r) }));
        return S;
      }),
    );
  }
  return kit ? cache[key].then((S) => (S.loadKit(kit), S)) : cache[key].then((S) => S.loadKit().then(() => S));
}
/**
 * The bare body for sculpting (the Rig's sculpt mode, operator/sculptLayers.js startSculpt): sculpt.js
 * 'anat' (torso, arms and legs one closed mesh: the forms of his muscles, no clothes), his bare head
 * (faceBare) and his bare hands ('handsBare': no gloves), skinned as the person's meshes, at lod's
 * spacings. Sculpted on demand (in workers), cached per lod. → Promise of [body, null (no legs of their
 * own), face, hands] (A.person's order).
 */
/** The next frame (or 100 ms, the page hidden: no frames then). */
function nextFrame() {
  return new Promise((r) => {
    const t = setTimeout(r, 100);
    globalThis.requestAnimationFrame?.(() => (clearTimeout(t), r()));
  });
}
export function loadAnatAssets({ lod = 'game', sync = false } = {}) {
  const key = 'anat:' + lod;
  if (cache[key]) return cache[key];
  const H = LOD[lod] ?? LOD.game;
  cache[key] = sculptParts(['anat', 'faceBare', 'handsBare'], { anat: H.person, faceBare: H.face, handsBare: H.handsBare }, { sync }).then(async (R) => {
    toFigure(P.H, R.faceBare);
    toFigure(P.R, R.handsBare);
    tuckWrist(R.handsBare); // (FEAT-495, WP-SCRIPTRUN4: its heel up the forearm drawn in)
    // (each part skinned in a frame of its own: the three in one were ~100 ms of a frame after a group was
    // placed; PLAN3 GL, ENG-81)
    // (the body's weights a slice a frame, then its geometry on a frame of its own)
    // (kept from an earlier open: neither sliced nor worked out; WP-SCULPTCACHE)
    R.anat.skinHit = skinTake(R.anat, 'anat');
    const tW = nowMs();
    const bw = sync || R.anat.skinHit ? null : await skinWeightsLater('anat', R.anat.pos, R.anat.lb);
    if (bw) loadStat('skinWeights', nowMs() - tW);
    if (!sync) await nextFrame();
    const body = geometryOf(R.anat, null, 'anat', bw);
    if (!sync) await nextFrame();
    const face = geometryOf(R.faceBare, null, 'face');
    if (!sync) await nextFrame();
    // (his bare hands' digits capsule chains on their own bones, as the seaman's: figureDetail.js fineSkin keeps each
    // segment rigid past its knuckle; without it the nails were blended onto the joint before, black: WP-RIGFAST found
    // it once the body came from its file in time for the tests)
    // (the occlusion of the grip's curl it was sculpted in lightened, as the sailor's own bare hands' (BARE_HAND_AO): a
    // clothed man wears these, and unlightened (down to 0.08) his fingertips were drawn near black from the front and
    // his hand on his hip a dark round knob past his elbow from behind; FEAT-361 WP-KITFIX3)
    for (let i = 0; i < R.handsBare.ao.length; i++) R.handsBare.ao[i] = 1 - (1 - R.handsBare.ao[i]) * BARE_HAND_AO;
    const hands = geometryOf(R.handsBare, null, 'hands');
    hands.userData.digitsRigid = true;
    groovedHands(hands); // (FEAT-494, WP-GARMENTS2: the low mesh's fingers apart)
    markNails(hands); // (FEAT-378: the nails marked for their polish)
    return [body, null, face, hands];
  });
  return cache[key];
}
/**
 * Your first-person arms and rifle at a finer level (PLAN3 ET, the ladder's top rung for the viewmodel: player/view/viewModel.js;
 * render/quality.js figureLadder.vmFull): only what the viewmodel takes (the body for the sleeves, the gloved hands, the
 * rifle, its magazine) sculpted at `lod` ('full': the fingers' joints and nails, the grip's texture), over the assets A
 * (the rest: A's own). Once per lod.
 */
export function loadViewModelAssets(A, { lod = 'full', sync = false } = {}) {
  const key = 'vm:' + lod;
  if (!cache[key]) {
    const H = LOD[lod] ?? LOD.full;
    cache[key] = sculptParts(['person', 'hands', 'gun', 'mag'], H, { sync }).then((R) => {
      toFigure(P.R, R.gun);
      toFigure(P.R, R.mag);
      toFigure(P.R, R.hands);
      return { body: geometryOf(R.person, null, 'body'), hands: geometryOf(R.hands, null, 'hands'), rifle: geometryOf(R.gun, REST.weapon), mag: geometryOf(R.mag, MGRAB) };
    });
  }
  return cache[key].then((F) => ({ ...A, person: [F.body, A.person?.[1], A.person?.[2], F.hands], rifle: F.rifle, mag: F.mag, vmLod: lod }));
}
/**
 * The person's four meshes, bare: his body and face sculpted bare, the legs with bare feet (bareFeet), his bare hands
 * (sculpt.js handsBare: each digit a chain on its own bones, apart from the others, nails; FEAT-284 WP-HANDS2. They were
 * the soldier's gloves recoloured: the fingers melted into each other round the rifle's grip, all four the same length,
 * the glove's knuckle pad a dark plank across them).
 */
function bareSet(A, R) {
  const t0 = nowMs();
  try {
    return bareSetOf(A, R);
  } finally {
    loadStat('assemble', nowMs() - t0);
  }
}
function bareSetOf(A, R) {
  toFigure(P.H, R.faceBare);
  return [geometryOf(R.personBare, null, 'body'), bareFeet(A.person[1]), geometryOf(R.faceBare, null, 'face'), R.handsBare ? sculptedBareHands(R.handsBare) : bareHands(A.person[3])];
}
/** The bare hands' sculpt (rifle-local) as the figure's hands: in figure space, skinned to his hands, the occlusion of the curl round the grip it was sculpted in lightened (BARE_HAND_AO). */
function sculptedBareHands(d) {
  if (d.figured) return d.figured;
  toFigure(P.R, d);
  tuckWrist(d); // (FEAT-495, WP-SCRIPTRUN4: its heel up the forearm drawn in)
  for (let i = 0; i < d.ao.length; i++) d.ao[i] = 1 - (1 - d.ao[i]) * BARE_HAND_AO;
  d.figured = geometryOf(d, null, 'hands');
  d.figured.userData.digitsRigid = true;
  groovedHands(d.figured); // (FEAT-494, WP-GARMENTS2: the low mesh's fingers apart)
  markNails(d.figured); // (FEAT-378: the nails marked for their polish)
  return d.figured;
}
/**
 * The legs with bare feet (browser check round 5: a seaman's bare feet were the soldier's boots drawn as
 * skin, boot shapes): the boots and the trouser hems shrink-wrapped onto the bare body's feet and calves
 * (sculpt.js skinDepth: its legs with the ankle's bones, the heel, the arch and the toes), fading out up
 * the shin, BARE_FEET.top. A copy (cached per geometry); the soldier's legs are untouched. Shoes and
 * stockings are painted on it (operator/garment.js), a period shoe is foot-shaped too.
 */
export const BARE_FEET = { top: 0.3, full: 0.22, steps: 3, eps: 0.0015 };
const BARE_FEET_CACHE = new WeakMap();
export function bareFeet(legs) {
  if (!legs?.attributes?.position) return legs;
  if (BARE_FEET_CACHE.has(legs)) return BARE_FEET_CACHE.get(legs);
  const g = legs.clone();
  const p = g.attributes.position, e = BARE_FEET.eps;
  // (kept in this browser from an earlier open: the same legs, the same numbers, the same code; WP-SCULPTCACHE)
  const slot = figureCacheOn() && GEO_PART.has(legs) ? feetSlot(GEO_PART.get(legs)) : null;
  const t0 = nowMs();
  const inH = slot ? inputHash([legs.attributes.position.array, legs.index?.array], JSON.stringify(BARE_FEET)) : null;
  const hit = slot ? takeCached(slot, inH) : null;
  if (hit && g.attributes.normal && hit.pos.length === p.array.length) {
    p.array.set(hit.pos);
    g.attributes.normal.array.set(hit.nrm);
    loadStat('figureCache', nowMs() - t0);
    BARE_FEET_CACHE.set(legs, g);
    return g;
  }
  const sd = (x, y, z) => SC.skinDepth(x, y, z);
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (y > BARE_FEET.top) continue;
    const w = y < BARE_FEET.full ? 1 : 1 - (y - BARE_FEET.full) / (BARE_FEET.top - BARE_FEET.full);
    for (let s = 0; s < BARE_FEET.steps; s++) {
      const d = sd(x, y, z);
      const gx = sd(x + e, y, z) - d, gy = sd(x, y + e, z) - d, gz = sd(x, y, z + e) - d;
      const n = Math.hypot(gx, gy, gz) || 1;
      const k = (d * w) / n;
      x -= gx * k;
      y -= gy * k;
      z -= gz * k;
    }
    p.setXYZ(i, x, Math.max(0.001, y), z);
  }
  g.computeVertexNormals();
  loadStat('bareFeet', nowMs() - t0);
  if (slot) keepCached(slot, inH, { pos: p.array, nrm: g.attributes.normal.array });
  BARE_FEET_CACHE.set(legs, g);
  return g;
}
/**
 * The gloved hands as bare ones: the same geometry (its buffers shared), the gloves' id (4) as skin's (1);
 * their occlusion lightened: it was baked round the rifle's grip, and a bare hand without it (a captain's
 * holding his papers) showed the inside of the fist and the fingers black (BARE_HAND_AO).
 */
export const BARE_HAND_AO = 0.5;
/**
 * The soldier's boots on soles of their own (FEAT-494, WP-GARMENTS2; garments.json sole): his legs' soles (sculpt.js gLegs,
 * id 5, the black polymer of his kit: a near-black slab under each boot at the figure distance, its 1.8 cm swollen by the
 * low mesh's spacing) drawn as his boot (id 11), whose program gives the band under sole.height its rubber's colour and
 * the welt's groove (operator/shader.js SOLE_GLSL). In place, once a geometry; → how many vertices.
 */
export function soleAsBoot(g) {
  const id = g?.attributes?.aId, P = g?.attributes?.position;
  if (!id || !P || g.userData?.soleAsBoot != null) return g?.userData?.soleAsBoot ?? 0;
  const top = SOLE.height + 0.012;
  let n = 0;
  for (let i = 0; i < id.count; i++) {
    if (Math.round(id.array[i]) !== 5 || P.array[i * 3 + 1] > top) continue;
    const ax = Math.abs(P.array[i * 3]);
    if (ax < 0.04 || ax > 0.22) continue;
    id.array[i] = 11;
    n++;
  }
  if (n) id.needsUpdate = true;
  (g.userData ??= {}).soleAsBoot = n;
  return n;
}
/** A coarse hand mesh's fingers read apart (operator/handGrooves.js: its occlusion darkened between them, once). */
export function groovedHands(g) {
  try {
    return fingerGrooves(g, digitJointList(humanDetailRig()));
  } catch {
    return 0;
  }
}
function bareHands(g) {
  const h = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(g.attributes)) h.setAttribute(k, a);
  h.setIndex(g.index);
  const id = g.attributes.aId.array.slice();
  for (let i = 0; i < id.length; i++) if (id[i] === 4) id[i] = 1;
  h.setAttribute('aId', new THREE.BufferAttribute(id, 1));
  const ao = g.attributes.aAO.array.map((a) => 1 - (1 - a) * BARE_HAND_AO);
  h.setAttribute('aAO', new THREE.BufferAttribute(ao, 1));
  h.boundingSphere = g.boundingSphere;
  return h;
}

function assemble(R) {
  toFigure(P.H, R.face);
  toFigure(P.R, R.hands);
  // (the kit not in yet (loadOperatorBody): empty geometries, filled in place as it comes, fillKit)
  const A = {
    person: [geometryOf(R.person, null, 'body'), geometryOf(R.legs, null, 'legs'), geometryOf(R.face, null, 'face'), geometryOf(R.hands, null, 'hands')],
    carrier: emptyGeometry('body'),
    pack: geometryOf(R.pack, REST.chest),
    helmet: emptyGeometry(),
    rifle: emptyGeometry(),
    mag: emptyGeometry(),
  };
  // (the soldier's own face: what he is deployed as wears on it, his sunglasses, operator/kitGear.js wearDefaultFace)
  A.person[2].userData.soldierFace = true;
  const black = mat('gunmetal', { color: '#18191a', rough: 0.5, metal: 0.3 });
  A.black = black;
  A.sling = slingGeometry();
  A.mic = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0.128, -0.005, 0.03], [0.11, -0.035, 0.08], [0.07, -0.055, 0.108], [0.042, -0.058, 0.113]].map(V3)), 16, 0.0035, 6);
  A.foam = new THREE.SphereGeometry(0.013, 12, 8);
  // what hangs on the pack (its 📦 file's pieces, chest-bone space: operator/wornGear.js; else made here as they were)
  const X = R.packExtras ?? null;
  const xg = (name) => {
    const x = X?.[name];
    if (!x?.idx?.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(x.pos, 3));
    if (x.nrm) g.setAttribute('normal', new THREE.BufferAttribute(x.nrm, 3));
    else g.computeVertexNormals();
    g.setIndex(new THREE.BufferAttribute(x.idx, 1));
    g.computeBoundingSphere();
    return g;
  };
  A.wornFrom = R.wornFrom ?? 'sculpt';
  A.antenna = xg('Antenna') ?? new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[-0.1, 1.46, -0.26], [-0.115, 1.7, -0.255], [-0.14, 1.95, -0.24], [-0.16, 2.05, -0.235]].map((a) => V3(a).sub(REST.chest))), 16, 0.0045, 6);
  A.bedroll = xg('Bedroll');
  A.manpack = xg('Manpack radio');
  A.whip = xg('Whip antenna');
  // a rope coil strapped on the back of the pack (ai/ropeTeam.js: a man who carries one, m.ropes),
  // in chest-bone space: a few loose wraps, flat against the pack, and the strap over them
  A.coil = xg('Rope coil') ? [xg('Rope coil')] : [0, 1, 2].map((i) => new THREE.TorusGeometry(0.135 + i * 0.012, 0.016, 6, 22).rotateZ(i * 0.5).translate(0.02 + i * 0.008, 1.2 - i * 0.01, -0.39 - i * 0.022).translate(-REST.chest.x, -REST.chest.y, -REST.chest.z));
  A.coilMat = mat('rope', { color: '#4d5236' });
  A.coilStrap = xg('Coil strap') ?? new THREE.BoxGeometry(0.045, 0.34, 0.012).translate(0.02, 1.2, -0.445).translate(-REST.chest.x, -REST.chest.y, -REST.chest.z);
  // the helmet's shock cords, on the shell, in head-bone space
  const HF = SC.HF, C = V3(HF.C), F = P.H;
  const hp = (d, off) => {
    const n = d.clone().normalize();
    const t = 1 / Math.sqrt((n.x / HF.A) ** 2 + (n.y / HF.B) ** 2 + (n.z / HF.Cc) ** 2);
    const q = n.clone().multiplyScalar(t).add(C);
    const nn = new THREE.Vector3((q.x - C.x) / (HF.A * HF.A), (q.y - C.y) / (HF.B * HF.B), (q.z - C.z) / (HF.Cc * HF.Cc)).normalize();
    q.add(nn.multiplyScalar(off));
    return new THREE.Vector3(...[0, 1, 2].map((k) => F.o[k] + F.x[k] * q.x + F.y[k] * q.y + F.z[k] * q.z)).sub(REST.head);
  };
  A.cords = [[[0.95, 0.22, 0.32], [0, 1, 0.12], [-0.95, 0.22, -0.32]], [[0.95, 0.22, -0.36], [0, 1, -0.18], [-0.95, 0.22, 0.36]]].map(([a, m, b]) => {
    const Av = V3(a), M = V3(m), Bv = V3(b), pts = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      pts.push(hp(Av.clone().lerp(M, t).lerp(M.clone().lerp(Bv, t), t), 0.0024));
    }
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.0019, 6);
  });
  // a hand grenade: an egg-shaped body with fragmentation grooves, the fuse and its lever
  const pts = [];
  for (let i = 0; i <= 12; i++) {
    const a = (i / 12) * Math.PI;
    pts.push(new THREE.Vector2(Math.sin(a) * 0.029 * (1 + 0.08 * Math.cos(a * 8)), -Math.cos(a) * 0.04));
  }
  A.grenade = new THREE.LatheGeometry(pts, 14);
  A.grenadeFuse = new THREE.CylinderGeometry(0.008, 0.01, 0.025, 8).translate(0, 0.05, 0);
  A.grenadeMat = mat('paint', { color: 0x3d4a2a, rough: 0.6, wear: 0.2 });
  A.flashTex = flashTexture();
  Object.assign(A, secondaryAndTorch(A), weaponKit());
  A.clips = operatorClips();
  fillKit(A, R);
  return A;
}
/** An empty geometry with the part's attributes (skin: skinned as that part), for a kit part not in yet. */
function emptyGeometry(skin = null) {
  const e = new Float32Array(0);
  return geometryOf({ pos: e, nrm: e, id: e, uv: e, ao: e, idx: new Uint16Array(0), lb: new Uint8Array(0) }, null, skin);
}
/** A geometry's attributes, index and data taken over by another (the kit filled in place: what shows it already shows it). */
function fillGeometry(to, from) {
  for (const k of Object.keys(to.attributes)) if (!from.attributes[k]) to.deleteAttribute(k);
  for (const [k, a] of Object.entries(from.attributes)) to.setAttribute(k, a);
  to.setIndex(from.index);
  Object.assign(to.userData, from.userData);
  to.boundingBox = null;
  to.boundingSphere = from.boundingSphere;
}
/**
 * The kit parts in R (the sculpt's data: carrier, helmet, gun, mag) into A's geometries, in place (WP-RIGFAST); the
 * compact carbine follows the rifle. A.tris counted again.
 */
function fillKit(A, R) {
  if (R.carrier) fillGeometry(A.carrier, geometryOf(R.carrier, null, 'body'));
  if (R.helmet) (toFigure(P.H, R.helmet), fillGeometry(A.helmet, geometryOf(R.helmet, REST.head)));
  if (R.gun) {
    toFigure(P.R, R.gun);
    fillGeometry(A.rifle, geometryOf(R.gun, REST.weapon));
    if (A.secondary) fillGeometry(A.secondary, compactCarbine(A.rifle));
  }
  if (R.mag) (toFigure(P.R, R.mag), fillGeometry(A.mag, geometryOf(R.mag, MGRAB)));
  A.tris = [...A.person, A.carrier, A.pack, A.helmet, A.rifle, A.mag].reduce((s, g) => s + g.index.count / 3, 0);
}
/** Rifle-local (x along the barrel) to weapon-bone space. */
function rl2w(x, y, z) {
  return new THREE.Vector3(...[0, 1, 2].map((k) => P.R.x[k] * x + P.R.y[k] * y + P.R.z[k] * z));
}
/** The same as a rotation (a library object authored rifle-local, the pirate's flintlock and holster: WP-REBASE). */
const RL_BASIS = new THREE.Matrix4().makeBasis(new THREE.Vector3(...P.R.x), new THREE.Vector3(...P.R.y), new THREE.Vector3(...P.R.z));
/**
 * The compact carbine: the rifle with its stock folded short and its barrel cut down; the
 * grips stay where they are, so the hands fit it as they do the rifle. → a new geometry.
 */
function compactCarbine(rifle) {
  const g = rifle.clone();
  const pos = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    let x = v.dot(V3(P.R.x));
    const y = v.dot(V3(P.R.y)), z = v.dot(V3(P.R.z));
    if (x > 0.6) x = 0.6 + (x - 0.6) * 0.45;
    else if (x < 0.22) x = 0.22 - (0.22 - x) * 0.55;
    pos.setXYZ(i, ...rl2w(x, y, z).toArray());
  }
  pos.needsUpdate = true;
  g.computeBoundingSphere();
  return g;
}
function secondaryAndTorch(A) {
  const g = compactCarbine(A.rifle);
  const v = new THREE.Vector3();
  // where it rides on the back (the weapon bone's slung pose, relative to the chest)
  const sl = solve(Object.assign(pose0(), { sling: 1 }));
  // the flame gun, along the rifle's axis with its grips where the rifle's are
  const steel = mat('steel', { color: '#5a5d60', rough: 0.4, dirt: 0.2 });
  const olive = mat('paint', { color: '#4c5236', rough: 0.7, wear: 0.2 });
  const dark = A.black;
  const parts = [];
  const along = (r, x0, x1, y, mat, seg = 14) => {
    const c = new THREE.CylinderGeometry(r, r, x1 - x0, seg);
    c.rotateZ(-Math.PI / 2);
    c.translate((x0 + x1) / 2, y, 0);
    parts.push([c, mat]);
  };
  along(0.024, 0.12, 0.9, 0.03, steel);
  along(0.034, 0.9, 0.97, 0.03, dark);
  along(0.012, 0.3, 0.92, -0.012, olive, 8); // the fuel line under the barrel
  const box = (w, h, d, x, y, rz, mat) => {
    const b = new THREE.BoxGeometry(w, h, d);
    b.rotateZ(rz);
    b.translate(x, y, 0);
    parts.push([b, mat]);
  };
  box(0.035, 0.11, 0.04, 0.28, -0.075, -0.35, dark); // pistol grip
  box(0.03, 0.09, 0.03, 0.56, -0.046, 0, dark); // front grip
  box(0.2, 0.06, 0.06, 0.2, 0.03, 0, olive); // valve body
  box(0.05, 0.03, 0.03, 0.94, -0.02, 0, steel); // igniter
  const torch = new THREE.Group();
  for (const [geo, mat] of parts) {
    const p2 = geo.attributes.position;
    for (let i = 0; i < p2.count; i++) {
      v.fromBufferAttribute(p2, i);
      p2.setXYZ(i, ...rl2w(v.x, v.y, v.z).toArray());
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    torch.add(m);
  }
  // twin fuel tanks and a gas bottle on the back, over the pack
  const tanks = new THREE.Group();
  for (const [x, r] of [[-0.075, 0.068], [0.075, 0.068], [0, 0.04]]) {
    const c = new THREE.Mesh(new THREE.CapsuleGeometry(r, 0.42, 6, 16), x === 0 ? steel : olive);
    c.position.set(x, 1.25 - REST.chest.y, -0.4 - (x === 0 ? 0.07 : 0));
    c.castShadow = true;
    tanks.add(c);
  }
  // where the rifle rides on the back when the carbine is in his hands
  const sl2 = solve(Object.assign(pose0(), { sling2: 1 }));
  return { secondary: g, slungPos: sl.weaponPos.clone(), slungQ: sl.weapon.clone(), slung2Pos: sl2.weaponPos.clone(), slung2Q: sl2.weapon.clone(), torchGun: torch, torchTanks: tanks, nozzle: rl2w(1.0, 0.03, 0) };
}
/** The drone kit from its files (FEAT-200, PLAN3 GX): the small quadcopter (drone-bone space, ~0.3 m across, its four
 * props on their pivots), the FPV goggles (head frame, over the glasses; the strap round the helmet) and the controller
 * (chest-bone space, held in front of the chest). */
const DRONE_KIT = { drone: 'vehicles/air/drone-fpv', goggles: 'props/fpv-goggles', ctrl: 'props/drone-controller' };
drawsFrom(...Object.values(DRONE_KIT));
/**
 * The combat knife (knife-local: the grip's centre at the origin, the blade along +y, the edge
 * towards +x, the flats facing z): a clip-point blade with a fuller, a guard, a ribbed black grip
 * and a pommel; its sheath on the right thigh (thigh-bone space) and where the knife sits in the
 * fist (hand-bone space) and in the sheath.
 */
function knifeKit() {
  const steel = mat('gunmetal', { color: '#3b3e42', rough: 0.3, metal: 0.85, wear: 0.2 });
  const fullerM = mat('gunmetal', { color: '#202224', rough: 0.45, metal: 0.8 });
  const gripM = mat('rubber', { color: '#141414', rough: 0.85 });
  const polyM = mat('plasticMatte', { color: '#1c1d1b', rough: 0.6 });
  const webM = mat('fabric', { color: '#5e5040' });
  const knife = new THREE.Group();
  const add = (grp, geo, mat, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    grp.add(m);
    return m;
  };
  // the blade: the spine straight, then the clip falling to the point; the edge with its belly
  const y0 = 0.062;
  const s = new THREE.Shape();
  s.moveTo(-0.012, y0);
  s.lineTo(-0.012, y0 + 0.112);
  s.quadraticCurveTo(-0.007, y0 + 0.15, 0.001, y0 + 0.178);
  s.quadraticCurveTo(0.016, y0 + 0.135, 0.016, y0 + 0.085);
  s.lineTo(0.016, y0 + 0.01);
  s.lineTo(0.011, y0);
  s.lineTo(-0.012, y0);
  const blade = new THREE.ExtrudeGeometry(s, { depth: 0.0024, bevelEnabled: true, bevelThickness: 0.0012, bevelSize: 0.0026, bevelSegments: 1, curveSegments: 10 });
  blade.translate(0, 0, -0.0012);
  add(knife, blade, steel);
  add(knife, new THREE.BoxGeometry(0.0045, 0.085, 0.0053), fullerM, -0.0045, y0 + 0.058); // the fuller, both flats
  add(knife, new THREE.BoxGeometry(0.058, 0.008, 0.017), fullerM, 0.001, y0 - 0.004); // guard
  add(knife, new THREE.CylinderGeometry(0.0125, 0.0135, 0.11, 12), gripM);
  for (let i = -2; i <= 2; i++) {
    const r = add(knife, new THREE.TorusGeometry(0.0132, 0.0018, 5, 14), gripM, 0, i * 0.019);
    r.rotation.x = Math.PI / 2;
  }
  add(knife, new THREE.CylinderGeometry(0.0135, 0.012, 0.012, 12), steel, 0, -0.061); // pommel
  // in the fist: as the pistol grip is held, the blade out of the top of the fist
  const knifeHand = { p: K_G0.clone(), q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(K_E0, K_B0, K_E0.clone().cross(K_B0))) };
  // in the sheath: blade down, edge forward, on the outside of the right thigh
  const knifeSheath = { p: V3(KNIFE_SHEATH).sub(REST.thighR), q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V3([0, 0, 1]), V3([0, -1, 0]), V3([1, 0, 0]))) };
  const sheath = new THREE.Group();
  const inner = new THREE.Group();
  inner.position.copy(knifeSheath.p);
  inner.quaternion.copy(knifeSheath.q);
  sheath.add(inner);
  add(inner, new THREE.BoxGeometry(0.05, 0.17, 0.021), polyM, 0.002, 0.145);
  add(inner, new THREE.BoxGeometry(0.056, 0.018, 0.027), polyM, 0.002, 0.066); // the mouth, the retention strap over the guard
  add(inner, new THREE.BoxGeometry(0.022, 0.03, 0.03), webM, -0.004, 0.047);
  const tip = add(inner, new THREE.CylinderGeometry(0.001, 0.034, 0.04, 4), polyM, 0.002, 0.25);
  tip.rotation.y = Math.PI / 4;
  tip.scale.set(1, 1, 0.45);
  // the leg strap round the thigh, and the hanger up to the belt
  const band = new THREE.TorusGeometry(0.086, 0.006, 6, 28);
  band.rotateX(Math.PI / 2);
  band.scale(1, 2.2, 1);
  const thighAt = (y) => V3([-0.1, 0.95, 0]).lerp(V3([-0.115, 0.52, 0.045]), (0.95 - y) / 0.43).sub(REST.thighR);
  add(sheath, band, webM, ...thighAt(0.82).toArray());
  add(sheath, new THREE.BoxGeometry(0.006, 0.07, 0.026), webM, ...V3([-0.195, 1.04, -0.065]).sub(REST.thighR).toArray());
  return { knife, knifeHand, knifeSheath, sheath };
}
/** The flash-bang (axis along y, centred): a short perforated cylinder, its fuse, spoon and pin; on the belt (hips space) and in the hand. */
function flashKit() {
  const body = mat('paint', { color: '#3a3f30', rough: 0.55, wear: 0.2 });
  const dark = mat('gunmetal', { color: '#15171a', rough: 0.6, metal: 0.4 });
  const steel = mat('steel', { color: '#8a8d8f', rough: 0.35 });
  const g = new THREE.Group();
  const add = (geo, mat, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    g.add(m);
    return m;
  };
  add(new THREE.CylinderGeometry(0.021, 0.021, 0.09, 16), body);
  for (const y of [-0.026, 0.026]) add(new THREE.CylinderGeometry(0.0215, 0.0215, 0.009, 16), dark, 0, y); // the vent holes
  add(new THREE.CylinderGeometry(0.009, 0.011, 0.022, 10), steel, 0, 0.056);
  add(new THREE.BoxGeometry(0.005, 0.075, 0.013), steel, 0.023, 0.02).rotation.z = 0.06;
  const ring = add(new THREE.TorusGeometry(0.011, 0.0017, 5, 14), steel, -0.016, 0.068);
  ring.rotation.y = Math.PI / 2;
  const flashBelt = { p: V3([-0.115, 1.0, 0.105]).sub(REST.hips), q: new THREE.Quaternion() };
  const flashHand = { p: V3(P.rw([0.285, -0.075, 0.035])).sub(REST.handR), q: new THREE.Quaternion().setFromUnitVectors(UP, K_B0.clone().normalize()) };
  return { flashbang: g, flashBelt, flashHand };
}
/**
 * The other primaries, in weapon-bone space (rifle-local laid out as the rifle: x along the
 * barrel, the pistol grip where the rifle's is, so the right hand fits each as it fits the rifle):
 * a pump shotgun (its pump a mesh of its own, slid along the barrel by the left hand: pumpAxis),
 * a pistol, and the machine gun's extras over the rifle (a heavy barrel, a box of belt, a bipod).
 */
function gunKit() {
  const steel = mat('gunmetal', { color: '#2a2c2e', rough: 0.42, wear: 0.25 });
  const poly = mat('plasticMatte', { color: '#1b1c1a', rough: 0.7 });
  const wood = mat('varnish', { color: '#5a3a22', rough: 0.6 });
  const olive = mat('paint', { color: '#4c5236', rough: 0.7, wear: 0.2 });
  // a part laid along the barrel (cylinder) or a box, both placed in rifle-local terms
  const tube = (g, r, x0, x1, y, z, mat, seg = 12) => {
    const c = new THREE.CylinderGeometry(r, r, x1 - x0, seg);
    c.rotateZ(-Math.PI / 2);
    c.translate((x0 + x1) / 2, y, z);
    return put(g, c, mat);
  };
  const box = (g, w, h, d, x, y, rz, mat, z = 0) => {
    const b = new THREE.BoxGeometry(w, h, d);
    b.rotateZ(rz);
    b.translate(x, y, z);
    return put(g, b, mat);
  };
  function put(g, geo, mat) {
    const p = geo.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      p.setXYZ(i, ...rl2w(v.x, v.y, v.z).toArray());
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    g.add(m);
    return m;
  }
  // the shotgun: stock, receiver, barrel over the magazine tube, the pump on the tube
  const shotgun = new THREE.Group();
  shotgun.name = 'shotgun';
  box(shotgun, 0.3, 0.05, 0.04, 0.02, -0.0, 0.1, wood); // the stock, dropping to the butt
  box(shotgun, 0.05, 0.13, 0.045, -0.12, -0.03, 0.1, poly); // the butt pad
  box(shotgun, 0.035, 0.11, 0.035, 0.28, -0.075, -0.35, wood); // the grip
  box(shotgun, 0.22, 0.065, 0.048, 0.3, 0.02, 0, steel); // the receiver
  tube(shotgun, 0.012, 0.4, 0.97, 0.035, 0, steel); // the barrel
  tube(shotgun, 0.0115, 0.4, 0.86, 0.0, 0, steel); // the magazine tube
  box(shotgun, 0.012, 0.012, 0.008, 0.95, 0.052, 0, steel); // the bead
  const pump = new THREE.Group();
  pump.name = 'pump';
  tube(pump, 0.022, 0.49, 0.65, 0.003, 0, wood, 14);
  shotgun.add(pump);
  // the pistol: slide over the frame, the grip where the rifle's is
  const pistol = new THREE.Group();
  pistol.name = 'pistol';
  box(pistol, 0.19, 0.032, 0.028, 0.335, 0.008, 0, steel); // the slide
  box(pistol, 0.15, 0.022, 0.026, 0.33, -0.018, 0, poly); // the frame, the dust cover
  box(pistol, 0.034, 0.11, 0.03, 0.28, -0.075, -0.35, poly); // the grip
  box(pistol, 0.05, 0.006, 0.02, 0.315, -0.045, 0, poly); // the trigger guard
  box(pistol, 0.008, 0.012, 0.008, 0.42, 0.028, 0, steel); // the front sight
  // the machine gun's extras over the rifle: a heavy barrel, a box of belt under it, a folded bipod
  const mg = new THREE.Group();
  mg.name = 'mgKit';
  tube(mg, 0.016, 0.62, 1.1, 0.045, 0, steel);
  box(mg, 0.12, 0.1, 0.07, 0.42, -0.1, 0, olive, 0.045);
  box(mg, 0.3, 0.01, 0.01, 0.88, 0.02, 0, steel, 0.018);
  box(mg, 0.3, 0.01, 0.01, 0.88, 0.02, 0, steel, -0.018);
  // the carbine (5.56 mm, short): a collapsible stock on its buffer tube (pushed in), the receiver,
  // a short handguard with a vertical grip where the rifle's foregrip is, a short barrel and its
  // flash hider; the rifle's magazine (the mag bone's, for the reload) in its well
  const carbine = new THREE.Group();
  carbine.name = 'carbine';
  tube(carbine, 0.014, -0.05, 0.2, 0.005, 0, poly); // the buffer tube
  box(carbine, 0.13, 0.05, 0.042, -0.02, -0.002, 0.04, poly); // the stock, collapsed onto it
  box(carbine, 0.028, 0.115, 0.046, -0.085, -0.02, 0.04, poly); // its butt plate
  box(carbine, 0.3, 0.068, 0.046, 0.35, 0.016, 0, steel); // the receiver
  box(carbine, 0.035, 0.11, 0.035, 0.28, -0.075, -0.35, poly); // the pistol grip
  box(carbine, 0.075, 0.035, 0.04, 0.44, -0.035, 0, steel); // the magazine well
  tube(carbine, 0.024, 0.5, 0.7, 0.018, 0, poly, 10); // the handguard (short)
  box(carbine, 0.03, 0.085, 0.03, 0.56, -0.046, 0, poly); // the vertical grip (the left hand)
  tube(carbine, 0.009, 0.7, 0.81, 0.02, 0, steel); // the barrel (short)
  tube(carbine, 0.013, 0.79, 0.84, 0.02, 0, steel); // the flash hider
  box(carbine, 0.012, 0.035, 0.01, 0.68, 0.055, 0, steel); // the front sight post
  box(carbine, 0.06, 0.035, 0.03, 0.33, 0.066, 0, poly); // the red dot
  // the marksman rifle (7.62 mm): a fixed stock with a cheek riser, a long free-floated handguard
  // and barrel with a muzzle brake, a scope on its rings, a bipod folded under the handguard
  const marksman = new THREE.Group();
  marksman.name = 'marksman';
  box(marksman, 0.28, 0.06, 0.045, 0.0, -0.005, 0.06, poly); // the stock
  box(marksman, 0.17, 0.025, 0.04, 0.03, 0.04, 0, poly); // the cheek riser
  box(marksman, 0.03, 0.13, 0.05, -0.14, -0.025, 0.06, poly); // the butt plate
  box(marksman, 0.34, 0.075, 0.05, 0.36, 0.016, 0, steel); // the receiver
  box(marksman, 0.035, 0.11, 0.035, 0.28, -0.075, -0.35, poly); // the pistol grip
  box(marksman, 0.08, 0.035, 0.042, 0.45, -0.038, 0, steel); // the magazine well
  tube(marksman, 0.027, 0.52, 0.86, 0.02, 0, poly, 10); // the handguard (long; the left hand under it)
  tube(marksman, 0.011, 0.86, 1.2, 0.02, 0, steel); // the barrel (long)
  box(marksman, 0.07, 0.032, 0.032, 1.215, 0.02, 0, steel); // the muzzle brake
  tube(marksman, 0.019, 0.25, 0.48, 0.1, 0, steel); // the scope's tube
  tube(marksman, 0.027, 0.46, 0.55, 0.1, 0, steel); // its objective bell
  tube(marksman, 0.023, 0.2, 0.26, 0.1, 0, steel); // its eyepiece
  box(marksman, 0.022, 0.04, 0.03, 0.3, 0.064, 0, steel); // the rings
  box(marksman, 0.022, 0.04, 0.03, 0.44, 0.064, 0, steel);
  box(marksman, 0.03, 0.025, 0.05, 0.84, -0.012, 0, steel); // the bipod's hinge
  box(marksman, 0.25, 0.012, 0.012, 0.97, -0.025, 0, steel, 0.018); // its legs, folded forward
  box(marksman, 0.25, 0.012, 0.012, 0.97, -0.025, 0, steel, -0.018);
  for (const [k, g] of Object.entries({ shotgun, pistol, carbine, marksman })) g.userData.points = gunPoints(k);
  return { guns: { shotgun, pistol, mg, carbine, marksman }, pumpAxis: rl2w(1, 0, 0) };
}
/**
 * Where the hands go on each weapon (rifle-local: x along the barrel, y up, from the weapon bone):
 * grip (the right hand on the pistol grip), fore (the left hand: the rifle's foregrip, the
 * carbine's vertical grip, under the marksman rifle's long handguard, the shotgun's pump, the top of
 * the MG's handguard, the pistol cupped under the right hand) and the muzzle: its rig file's hold
 * (GUN_HOLD; the clips put the hands there: WEAPON_STYLE lGo / rGo).
 */
export function gunPoints(kind) {
  const H = GUN_HOLD[kind] ?? GUN_HOLD.rifle;
  return { grip: H.grip.slice(), fore: H.fore.slice(), muzzle: H.muzzle };
}
/** The knife with its sheath and the flash-bang, the other primaries (shotgun, pistol, the MG's extras), and where they sit (plain three.js: tests use it headless). */
export function weaponKit() {
  return Object.assign(knifeKit(), flashKit(), gunKit());
}
function flashTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,250,220,1)');
  gr.addColorStop(0.25, 'rgba(255,200,90,.9)');
  gr.addColorStop(1, 'rgba(255,120,20,0)');
  g.fillStyle = gr;
  g.translate(64, 64);
  for (let i = 0; i < 6; i++) {
    g.rotate(Math.PI / 3);
    g.beginPath();
    g.moveTo(0, -6);
    g.lineTo(64, 0);
    g.lineTo(0, 6);
    g.fill();
  }
  g.beginPath();
  g.arc(0, 0, 30, 0, 7);
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function slingGeometry() {
  const pts = [P.rw([0.03, -0.05, -0.022]), [-0.2, 1.45, 0.135], [-0.16, 1.532, 0.03], [-0.07, 1.535, -0.118], [0.07, 1.535, -0.118], [0.163, 1.532, 0.03], [0.19, 1.4, 0.16], [0.185, 1.22, 0.215], P.rw([0.5, 0.004, -0.042])].map(V3);
  const cv = new THREE.CatmullRomCurve3(pts);
  const N = 120, w = 0.0125, t = 0.0016;
  const pos = [], nrm = [], ids = [], uvs = [], aos = [], si = [], sw = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N, c = cv.getPoint(u), tg = cv.getTangent(u);
    const out = new THREE.Vector3(c.x, 0, c.z).normalize();
    const side = new THREE.Vector3().crossVectors(tg, out).normalize(), nn = new THREE.Vector3().crossVectors(side, tg).normalize();
    const ww = Math.min(1, mx0(1 - u / 0.2) + mx0((u - 0.82) / 0.18));
    for (const [a, b] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
      const v = c.clone().addScaledVector(side, a * w).addScaledVector(nn, b * t);
      pos.push(v.x, v.y, v.z);
      const vv = nn.clone().multiplyScalar(b).addScaledVector(side, a * 0.4).normalize();
      nrm.push(vv.x, vv.y, vv.z);
      ids.push(12);
      uvs.push(0, 0);
      aos.push(0.85);
      si.push(BI.weapon, BI.chest, 0, 0);
      sw.push(ww, 1 - ww, 0, 0);
    }
  }
  for (let i = 0; i < N; i++)
    for (let k = 0; k < 4; k++) {
      const a = i * 4 + k, b = i * 4 + ((k + 1) % 4), c = a + 4, d = b + 4;
      idx.push(a, c, b, b, c, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('aId', new THREE.Float32BufferAttribute(ids, 1));
  g.setAttribute('aUV', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('aAO', new THREE.Float32BufferAttribute(aos, 1));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  g.setIndex(idx);
  return g;
}

/* ================= physics: lightweight rigid bodies for dropped gear ================= */
/**
 * Gravity, bounce and friction for detached objects. Collides with the ground (ground(x, z)),
 * axis-aligned boxes ({ box: THREE.Box3 }) and, if given, solid(x, y, z) (a voxel world).
 */
export class PhysicsWorld {
  constructor({ ground = () => 0, boxes = () => [], solid = null } = {}) {
    this.bodies = [];
    this.ground = ground;
    this.boxes = boxes;
    this.solid = solid;
  }
  add(o, pts) {
    const b = { o, pts, v: new THREE.Vector3(), w: new THREE.Vector3(), sl: 0, asleep: false, I: Math.max(0.004, pts.reduce((m, p) => Math.max(m, p.lengthSq()), 0) * 0.35) };
    this.bodies.push(b);
    return b;
  }
  remove(b) {
    const i = this.bodies.indexOf(b);
    if (i >= 0) this.bodies.splice(i, 1);
  }
  step(dt, sub = 3) {
    for (let s = 0; s < sub; s++) for (const b of this.bodies) this.stepBody(b, dt / sub);
  }
  stepBody(b, dt) {
    if (b.asleep || dt <= 0) return;
    const { o, v, w } = b;
    v.y -= 9.81 * dt;
    o.position.addScaledVector(v, dt);
    const wl = w.length();
    if (wl > 1e-5) o.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(w.clone().divideScalar(wl), wl * dt));
    o.updateMatrixWorld();
    const wp = new THREE.Vector3(), n = new THREE.Vector3();
    const boxes = this.boxes();
    for (const p of b.pts) {
      wp.copy(p).applyMatrix4(o.matrixWorld);
      let pen = 0;
      const gy = this.ground(wp.x, wp.z);
      if (wp.y < gy) {
        pen = gy - wp.y;
        n.set(0, 1, 0);
      } else if (this.solid && this.solid(wp.x, wp.y, wp.z)) {
        let k = 0;
        while (k < 12 && this.solid(wp.x, wp.y + k * 0.05, wp.z)) k++;
        pen = k * 0.05;
        n.set(0, 1, 0);
      } else
        for (const ob of boxes) {
          const bx = ob.box;
          if (wp.x > bx.min.x && wp.x < bx.max.x && wp.z > bx.min.z && wp.z < bx.max.z && wp.y < bx.max.y && wp.y > bx.min.y) {
            const c = [[wp.x - bx.min.x, -1, 0, 0], [bx.max.x - wp.x, 1, 0, 0], [bx.max.y - wp.y, 0, 1, 0], [wp.z - bx.min.z, 0, 0, -1], [bx.max.z - wp.z, 0, 0, 1]].sort((a, c2) => a[0] - c2[0])[0];
            pen = c[0];
            n.set(c[1], c[2], c[3]);
            break;
          }
        }
      if (pen > 0) {
        o.position.addScaledVector(n, pen);
        wp.addScaledVector(n, pen);
        const r = wp.clone().sub(o.position);
        const vp = v.clone().add(new THREE.Vector3().crossVectors(w, r));
        const vn = vp.dot(n);
        if (vn < 0) {
          const rn = new THREE.Vector3().crossVectors(r, n);
          const j = (-1.25 * vn) / (1 + rn.lengthSq() / b.I);
          const imp = n.clone().multiplyScalar(j);
          const vt = vp.clone().addScaledVector(n, -vn);
          const vtl = vt.length();
          if (vtl > 1e-4) imp.addScaledVector(vt, -Math.min(0.6 * j, vtl * 0.8) / vtl);
          v.add(imp);
          w.add(new THREE.Vector3().crossVectors(r, imp).divideScalar(b.I));
        }
      }
    }
    w.multiplyScalar(0.985);
    v.x *= 0.998;
    v.z *= 0.998;
    if (v.length() < 0.06 && w.length() < 0.2) {
      b.sl += dt;
      if (b.sl > 0.6) b.asleep = true;
    } else b.sl = 0;
  }
}

/* ================= one animated soldier ================= */
// the primaries: the rifle's mesh as it is ('rifle'), with extras over it ('mg'), or hidden under one of their own
// (ownMag: a mesh of its own with the rifle's magazine kept in its well, for the reloads: the
// carbine, the marksman rifle)
const PRIMARY_MESH = { rifle: 'rifle', mg: 'extra', shotgun: 'own', pistol: 'own', carbine: 'ownMag', marksman: 'ownMag' };
// each handling kind's gun (ai/recoil.js GUNS) for its firing clips when no recoil was set
const GUN_OF = { shotgun: 'shotgun', pistol: 'pistol', mg: 'mg', marksman: 'marksman' };
// the sidearm pistol in its holster (hips-bone space): where hipHolster leaves the weapon bone
let HOLSTERED = null;
function holstered() {
  if (HOLSTERED) return HOLSTERED;
  const o = solve(hipHolster('pistol', 1));
  const c = (pos, q) => new THREE.Matrix4().compose(pos, q, new THREE.Vector3(1, 1, 1));
  const M = c(REST.spine.clone().sub(REST.hips), o.spine).multiply(c(REST.chest.clone().sub(REST.spine), o.chest)).multiply(c(o.weaponPos, o.weapon));
  const p = new THREE.Vector3(), q = new THREE.Quaternion();
  M.decompose(p, q, new THREE.Vector3());
  return (HOLSTERED = { p, q });
}
const HIDDEN = new THREE.MeshBasicMaterial({ visible: false });
const _pm = new THREE.Matrix4(), _pv = new THREE.Vector3();
// the pump at rest (rifle-local x of the palm on it) and the palm's place across the barrel
const PUMP_REST = P.fgp.c[0];
const PUMP_PERP = (() => {
  const ax = rl2w(1, 0, 0), v = V3(P.rw(P.fgp.c)).sub(REST.weapon);
  return v.addScaledVector(ax, -v.dot(ax));
})();
// every clip a weapon's style may replace (weaponClips), and the clips as baked first (operatorClips)
const STYLED = [...Object.keys(CLIPS).filter((k) => !NO_STYLE[k] && !SHOOT[k]), 'holsterRifle', 'drawRifle'];
const BASE_CLIPS = new Set();
// (the custom clips compiled, per definition; the missing ones warned of once)
const CUSTOM_C = new WeakMap();
const MISSING = new Set();
/** A custom clip changed in place (the editor): compiled again when next played. */
export function forgetCustom(c) {
  CUSTOM_C.delete(c);
}
const HEAD_FRAME = V3(P.H.o);
// (fitParkour: the ankle's height over the sole, as the parkour keys place the feet)
const PK_ANKLE = 0.1;
const PK_BAND = 0.1;
const _pkA = new THREE.Vector3();
const _wfT = new THREE.Vector3(), _wfE = new THREE.Vector3();
const NO_TWIST = 2.3;
const ROPE_L = V3(P.rw(P.fgp.c)).sub(REST.handL); // the left palm (where it holds the foregrip)
/** Each palm in its hand bone's frame (where a hand closes on a staff: the foregrip's, the pistol grip's): render/frigateCrew.js. */
export const PALM = { L: ROPE_L.clone(), R: V3(P.rw(P.pg.c)).sub(REST.handR) };
const ROPE_H = V3([0, 0.92, 0.17]).sub(REST.hips); // the belay device on the harness
// aiming at a point on the ground (where the target stands): at his chest, from the shooter's eyes
const AIM_H = 1.2;
const EYE_H = { crouchAim: 1.0, crouchShoot: 1.0, kneelAim: 1.0, kneelShoot: 1.0, sitAim: 1.05, sitShoot: 1.05 };
/**
 * An operator: build it from loaded assets, add .group to the scene, and each frame call
 * update(dt). play(name) cross-fades to a clip; setAim(point) twists the upper body towards a
 * point while moving; detach(part, physics) drops the rifle, helmet or pack.
 * onRelease(worldPos, figure) is called when a thrown grenade leaves the hand.
 */
/**
 * Two-bone inverse kinematics on the figure's own bones (world space): the upper arm turned so the
 * elbow is where the arm's lengths and the pole put it, the forearm so the wrist reaches T.
 */
const _q = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
function turnWorld(bone, from, to) {
  const q = _q[0].setFromUnitVectors(from.normalize(), to.normalize());
  const wq = bone.getWorldQuaternion(_q[1]);
  const pq = bone.parent.getWorldQuaternion(_q[2]);
  bone.quaternion.copy(pq.invert().multiply(q.multiply(wq)));
  bone.updateMatrixWorld(true);
}
/** Two bones to a target, any limb (an arm: upper, fore, hand; a leg: thigh, shin, foot). */
const _ikA = new THREE.Vector3(), _ikB = new THREE.Vector3();
/** A hand's target within this share of his arm's length (applyIKPose reach: the elbow a little bent). */
const REACH_K = 0.96;
// (landFeet: a foot within this of its point (m) has landed; each m the hips move costs this much of a miss; the ways tried)
const LAND_OK = 0.005, LAND_MOVE = 0.05;
// (landFeet: a hand's miss counts this much of a foot's (the feet hold his weight; gripOn draws the shoulder out for a hand))
const LAND_HAND = 0.5;
// (gripOn: a hand's grip within this of its point (m) is on; the rounds at most)
const GRIP_OK = 0.002, GRIP_ROUNDS = 8, GRIP_STEP = 0.15, GRIP_SWING_COST = 0.01;
// (gripOn: the elbow's swings tried (rad) when the wrist's range keeps the grip off its point)
const GRIP_SWING = [0.5, -0.5, 1, -1, 1.5, -1.5];
/** (a climber's) The grip point's offset from the wrist (world, the figure's scale sc) with the hand turned to HD (palm, fingers: orientBone's frame). */
function gripOffset(s, HD, sc = 1) {
  const X = HD.palm.clone().multiplyScalar(s === 'L' ? -1 : 1).normalize();
  const f = HD.fingers.clone().negate();
  const Y = f.addScaledVector(X, -f.dot(X)).normalize();
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, X.clone().cross(Y)));
  return HAND_GRIP[s].clone().multiplyScalar(sc).applyQuaternion(q);
}
const LAND_DIRS = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 0], [1, -1, 0], [1, 0, 1], [1, 0, -1], [0, 1, 1], [0, 1, -1]].map((v) => new THREE.Vector3(...v).normalize());
// (reachFor: how a lean towards the bars is shared, the hips most (the attack position: the back
// nearly straight); and how far from upright his head may stand, rad: looking ahead, not down)
const REACH_SHARE = { hips: 0.72, spine: 0.16, chest: 0.12 };
const HEAD_UP = 0.6;
export function limbIK(upper, lower, end, T, pole) {
  return armIK(upper, lower, end, T, pole);
}
export function armIK(upper, fore, hand, T, pole) {
  const S = upper.getWorldPosition(new THREE.Vector3()), E = fore.getWorldPosition(new THREE.Vector3()), W = hand.getWorldPosition(new THREE.Vector3());
  const a = S.distanceTo(E), b = E.distanceTo(W);
  const E1 = ikV(S, T, a, b, pole);
  turnWorld(upper, E.clone().sub(S), E1.clone().sub(S));
  const W1 = hand.getWorldPosition(new THREE.Vector3()), E2 = fore.getWorldPosition(new THREE.Vector3());
  turnWorld(fore, W1.sub(E2), T.clone().sub(E2));
}
/**
 * The beam of a torch or a weapon light in the air (render/lightBeams.js: seen in fog, rain, smoke
 * and dust, thin in clear air, soft at its rim, fading along its length); 1 m long along +y from its tip.
 */
export function makeBeam(len = 9) {
  const m = makeLightBeam({ half: 0.3, color: '#fff1d0', gain: 0.07, len });
  m.visible = false;
  return m;
}
const _Y = new THREE.Vector3(0, 1, 0);
export function placeBeam(m, from, dir) {
  m.position.copy(from);
  m.quaternion.setFromUnitVectors(_Y, dir.clone().normalize());
  m.scale.setScalar(m.userData.len);
}
/**
 * A long coat's skirts (operator/garment.js draws them: region 5 the cloth, 6 its lining): from the
 * waist to the knee, open at the front (cut away more towards the hem) and split up the back (the
 * vent); two layers, the lining inside. Skinned to the hips and, lower down, the thigh on each side
 * (the front panels follow the legs most), so they swing with his stride. aUV: x the distance from the
 * front edge round the hem (m), y down from the waist (0..1). Shared by every figure.
 */
let SKIRT_GEO = null;
export function coatSkirtGeometry() {
  if (SKIRT_GEO) return SKIRT_GEO;
  const NR = 12, NA = 44;
  const pos = [], nrm = [], uv = [], gg = [], si = [], sw = [], idx = [];
  for (let layer = 0; layer < 2; layer++) {
    const base = pos.length / 3;
    for (let r = 0; r <= NR; r++) {
      const h = r / NR;
      const y = 1.04 - h * 0.54;
      const rx = 0.178 + 0.07 * h ** 1.2 + (layer ? -0.006 : 0), rz = 0.142 + 0.06 * h ** 1.2 + (layer ? -0.006 : 0);
      const a0 = 0.22 + 0.62 * h ** 1.4; // the front edge (angle from the front, each side)
      const vent = h > 0.42 ? 0.035 : 0; // the vent up the back
      // round the left side from its front edge to the vent, then the right side from the vent to its front edge
      for (let k = 0; k <= NA; k++) {
        const side = k <= NA / 2 ? 1 : -1;
        const u = side > 0 ? k / (NA / 2) : (k - NA / 2) / (NA / 2);
        const th = side > 0 ? a0 + (Math.PI - vent - a0) * u : -(Math.PI - vent) + (Math.PI - vent - a0) * u;
        const x = Math.sin(th) * rx, z = Math.cos(th) * rz + 0.004;
        pos.push(x, y, z);
        const n = [Math.sin(th) / rx, 0.12, Math.cos(th) / rz];
        const l = Math.hypot(...n);
        nrm.push(...n.map((v) => (layer ? -v : v) / l));
        // (from the front edge, round the hem)
        uv.push(side > 0 ? Math.abs(th - a0) * rx : Math.abs(th + a0) * rx, h);
        gg.push(layer ? 6 : 5, h);
        const sd = Math.sin(th) > 0 ? 'L' : 'R';
        const f = 0.35 + 0.45 * Math.max(0, Math.cos(th));
        const wT = 0.85 * h ** 1.3 * f;
        si.push(BI.hips, BI['thigh' + sd], 0, 0);
        sw.push(1 - wT, wT, 0, 0);
      }
    }
    for (let r = 0; r < NR; r++)
      for (let k = 0; k < NA; k++) {
        if (k === NA / 2) continue; // (the vent: the two sides are not joined across the back)
        const a = base + r * (NA + 1) + k, b = a + 1, c = a + NA + 1, d = c + 1;
        if (layer) idx.push(a, b, c, b, d, c);
        else idx.push(a, c, b, b, c, d);
      }
  }
  const g = new THREE.BufferGeometry();
  const n = pos.length / 3;
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('aUV', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aG', new THREE.Float32BufferAttribute(gg, 2));
  g.setAttribute('aId', new THREE.Float32BufferAttribute(new Float32Array(n), 1));
  g.setAttribute('aAO', new THREE.Float32BufferAttribute(new Float32Array(n).fill(0.9), 1));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return (SKIRT_GEO = g);
}

let FACE_SEED = 0;
// (turnHead's: the face's frame in the head bone, sculpt.js P.H: the head is sculpted turned to its aim)
const _fv = new THREE.Vector3(), _fm = new THREE.Matrix4(), _fq = new THREE.Quaternion(), _fe = new THREE.Euler();
const _nt = [0, 0, 0], _ns = [0, 0], _au = new Float32Array(14);
const _fx = V3(P.H.x), _fy = V3(P.H.y), _fz = V3(P.H.z);
const _fo = new THREE.Vector3(P.H.o[0], P.H.o[1] + 0.017, P.H.o[2]).sub(REST.head);
// (WP-PORTRAIT: his eyes' fronts in his head bone's frame, the left and the right: faceRig.js FC.E's middles + the ball's radius ahead)
const _eyeFront = [1, -1].map((s) => new THREE.Vector3(P.H.o[0], P.H.o[1], P.H.o[2]).sub(REST.head).addScaledVector(_fx, s * FC.E[0]).addScaledVector(_fy, FC.E[1]).addScaledVector(_fz, FC.E[2] + FC.RE));
/** Hair's strands (a canvas, made once: fine light and dark streaks along v), for its map and bump. */
let STRANDS = null;
function strandTexture() {
  if (STRANDS || typeof document === 'undefined') return STRANDS;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const g = c.getContext?.('2d');
  if (!g) return null;
  g.fillStyle = '#b8b8b8';
  g.fillRect(0, 0, 64, 256);
  for (let k = 0; k < 420; k++) {
    const x = Math.random() * 64, w = 0.5 + Math.random() * 1.2, v = Math.floor(120 + Math.random() * 135);
    g.strokeStyle = `rgb(${v},${v},${v})`;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(x, 0);
    g.bezierCurveTo(x + (Math.random() - 0.5) * 6, 90, x + (Math.random() - 0.5) * 6, 170, x + (Math.random() - 0.5) * 4, 256);
    g.stroke();
  }
  STRANDS = new THREE.CanvasTexture(c);
  STRANDS.wrapS = STRANDS.wrapT = THREE.RepeatWrapping;
  STRANDS.colorSpace = THREE.SRGBColorSpace;
  return STRANDS;
}
/* ================= his body: the skeleton's proportions (sim/body.js) ================= */
/**
 * The figure's bones laid out for a body (sim/body.js layout): each bone's map (its length along its
 * rest axis, its width across: the neck, the arms, the legs; the trunk by its widths and the spine's
 * lengths; the head, hands and feet by their size), the shoulders' offset by their width. The legs
 * put the feet back on the ground: the hips' height is what the legs make it.
 */
const rax = (a, b) => [REST[b].x - REST[a].x, REST[b].y - REST[a].y, REST[b].z - REST[a].z];
const RIG_NODES = [
  { id: 'root', parent: null },
  { id: 'hips', parent: 'root', M: (B) => diag3(bf(B, 'hips'), bf(B, 'waist'), bf(B, 'torsoW')) },
  { id: 'spine', parent: 'hips', M: (B) => diag3(bf(B, 'torsoW'), bf(B, 'chest'), bf(B, 'torsoW')) },
  { id: 'chest', parent: 'spine', M: (B) => diag3(bf(B, 'torsoW'), bf(B, 'chest'), bf(B, 'torsoW')) },
  { id: 'neck', parent: 'chest', M: (B) => axis3(rax('neck', 'head'), bf(B, 'neck'), bf(B, 'neckW')) },
  { id: 'head', parent: 'neck', M: (B) => uni3(bf(B, 'head')) },
  ...['R', 'L'].flatMap((s) => [
    { id: 'upperArm' + s, parent: 'chest', off: (B) => diag3(bf(B, 'shoulders'), bf(B, 'chest'), bf(B, 'torsoW')), M: (B) => axis3(rax('upperArm' + s, 'foreArm' + s), bf(B, 'upperArm') * asymK(B, 'arm', s), bf(B, 'upperArmW') * asymK(B, 'armW', s)) },
    { id: 'foreArm' + s, parent: 'upperArm' + s, M: (B) => axis3(rax('foreArm' + s, 'hand' + s), bf(B, 'foreArm') * asymK(B, 'arm', s), bf(B, 'foreArmW') * asymK(B, 'armW', s)) },
    { id: 'hand' + s, parent: 'foreArm' + s, M: (B) => uni3(bf(B, 'hand')) },
  ]),
  { id: 'weapon', parent: 'chest', off: () => I3 },
  { id: 'mag', parent: 'weapon' },
  { id: 'bag', parent: 'root' },
  { id: 'drone', parent: 'root' },
  ...['R', 'L'].flatMap((s) => [
    { id: 'thigh' + s, parent: 'hips', M: (B) => axis3(rax('thigh' + s, 'shin' + s), bf(B, 'thigh'), bf(B, 'thighW') * asymK(B, 'legW', s)) },
    { id: 'shin' + s, parent: 'thigh' + s, M: (B) => axis3(rax('shin' + s, 'foot' + s), bf(B, 'shin'), bf(B, 'shinW') * asymK(B, 'legW', s)) },
    { id: 'foot' + s, parent: 'shin' + s, M: (B) => uni3(bf(B, 'foot')) },
  ]),
].map((n) => ({ ...n, J: REST[n.id].toArray() }));
const RIG_UNDER = (() => {
  const out = new Set(['hips']);
  for (const [n, par] of BONES) if (out.has(par)) out.add(n);
  return [...out];
})();
const RIG_GROUND = { node: 'footR', y: (B) => REST.footR.y * bf(B, 'foot'), under: RIG_UNDER };
/**
 * His posture as bends of his bones (sim/body.js POSTURE_FIELDS; PLAN3 FH): [[bone, [x, y, z] radians, the bone's own
 * frame: x forward, z to his right], …]. A stoop rounds the upper back and carries the neck forward, the head tipped
 * back to keep his eyes level; the spine's curve hollows the lower back and brings the chest back over it; the lean
 * tilts his trunk, the neck and head righting themselves.
 */
export function postureBends(po) {
  if (!po) return [];
  const s = po.stoop ?? 0, w = po.sway ?? 0, h = po.head ?? 0, l = po.lean ?? 0;
  return [
    ['spine', [0.1 * s - 0.16 * w, 0, -0.06 * l]],
    ['chest', [0.26 * s + 0.12 * w, 0, -0.05 * l]],
    ['neck', [0.16 * s + 0.28 * h, 0, 0.07 * l]],
    ['head', [-0.24 * s - 0.22 * h, 0, 0.04 * l]],
  ].filter(([, e]) => e[0] || e[2]);
}
/** What the jiggle costs (operator/rig.js jiggleStep: figures stepped and the ms spent, added up since the page loaded; the tools' and the checks'). */
export const JIGGLE_COST = { figures: 0, ms: 0 };
/** How much of gravity's turn in a lump's frame it feels (a belly flattens on his back, hangs when he bends over). */
const JIG_GRAVITY = 0.3;
/** The most a bone's acceleration counts for (m/s²) and the time a jolt takes to reach the flesh (s). */
const JIG_A_MAX = 40, JIG_SOFTEN = 0.05;
/** Under clothes by patterns that do not follow it (not fitted to his bare body) a lump swings this much of its way (those that do: src/files/rules/softSkin.json follow.underCloth, FEAT-24); the garments that cover the seat and thighs, and those that do not cover the trunk. */
const JIG_UNDER_CLOTH = 0.25, JIG_LEGWEAR = /trousers|breeches|skirt|robe|coat|dress|kilt|cloak|gown/i, JIG_NOT_TOP = /trousers|breeches|skirt|scarf|hat|belt|kilt/i;
/** The figure's joints for a body: sim/body.js layout's { J, M, map }. */
export const rigLayout = (B) => layout(RIG_NODES, B, RIG_GROUND);
const _jigA = [0, 0, 0];
const m3v = (M, v, out) => out.set(M[0] * v.x + M[1] * v.y + M[2] * v.z, M[3] * v.x + M[4] * v.y + M[5] * v.z, M[6] * v.x + M[7] * v.y + M[8] * v.z);
// (the bind's identity: a mesh bound to his skeleton keeps the skeleton's inverses, his body's)
const BIND_I = new THREE.Matrix4();
// the anatomy's segments on the figure's bones (render/anatomyVision.js drawn on him: the x-ray, the echo)
const SEG_BONE = { head: 'head', neck: 'neck', chest: 'chest', abdomen: 'spine', pelvis: 'hips', trunk: 'spine' };
for (const s of ['L', 'R']) for (const k of ['upperArm', 'foreArm', 'hand', 'thigh', 'shin', 'foot']) SEG_BONE[k + s] = k + s;
const SEG_AXIS = {}; // a limb's anatomy axis turned onto the rig's rest axis
for (const s of ['L', 'R']) {
  for (const [k, c] of [['upperArm', 'foreArm'], ['foreArm', 'hand'], ['thigh', 'shin'], ['shin', 'foot']]) {
    const sg = SEGMENT[k + s];
    SEG_AXIS[k + s] = new THREE.Quaternion().setFromUnitVectors(V3(sg.b).sub(V3(sg.a)).normalize(), REST[c + s].clone().sub(REST[k + s]).normalize());
  }
  SEG_AXIS['hand' + s] = SEG_AXIS['foreArm' + s];
}
// (scratch: the per-frame fit allocates nothing)
const _bv = Array.from({ length: 10 }, () => new THREE.Vector3());
const _bq = Array.from({ length: 8 }, () => new THREE.Quaternion());
/** Two bones (lengths a, b) from S to the target T, the elbow (knee) towards `pole`: the joint's place, into out. */
function ik2(S, T, a, b, pole, out) {
  const dir = _bv[8].copy(T).sub(S);
  const d = Math.max(1e-4, Math.min(dir.length(), a + b - 1e-4));
  dir.normalize();
  const c = Math.max(-1, Math.min(1, (a * a + d * d - b * b) / (2 * a * d))), s = Math.sqrt(Math.max(0, 1 - c * c));
  const pp = _bv[9].copy(pole).addScaledVector(dir, -pole.dot(dir));
  if (pp.lengthSq() < 1e-10) pp.set(0, 0, 1).addScaledVector(dir, -dir.z);
  pp.normalize();
  return out.copy(S).addScaledVector(dir, a * c).addScaledVector(pp, a * s);
}
const CUE_AT = new THREE.Vector3();
/* ------------------------------------------------------------ the ladder's small things (PLAN3 ET) */

/** Head-local (operator/sculpt.js P.H: x his left, y up, z forward) into figure space. */
const headToFig = (x, y, z) => [0, 1, 2].map((k) => P.H.o[k] + P.H.x[k] * x + P.H.y[k] * y + P.H.z[k] * z);
/** Where a bruise of a zone (sim/wounds.js e.wounds) shows, in the bind pose: [x, y, z, radius m]. */
export const BRUISE_AT = {
  head: [...headToFig(0.052, -0.006, 0.066), 0.02],
  torso: [-0.085, 1.2, 0.11, 0.05],
  armL: [0.285, 1.29, 0.075, 0.035],
  armR: [-0.32, 1.3, 0.06, 0.035],
  legL: [0.107, 0.74, 0.09, 0.045],
  legR: [-0.107, 0.74, 0.09, 0.045],
};
/**
 * His looks' jewellery (setJewellery) as its 📦 objects (FEAT-198, WP-F198: operator/kitGear.js jewelParts): [{ bone,
 * mesh (in its bone's frame; bone 'headFrame': his head's frame), object }]. kinds: necklace, chain, earrings, studs,
 * bracelet, nose, brow, lip, ring (his left hand), ringR (his right), and the head jewellery library's models (FEAT-368:
 * sim/headJewellery.js, at their points on his head; head: { model, H, n }, operator/headJewels.js); metal gold, silver,
 * steel or brass.
 */
export function jewelMeshes(kinds, metal = 'gold', head = null) {
  return jewelParts(kinds, metal, head);
}

/**
 * The ICT head's files asked for once by the first figure that wants them (FEAT-248); failed: his far rung stays
 * (operator/ictFar.js). far: the far rung's bake, asked for the same way (WP-NOSCULPTHEAD).
 */
export const ICT_LOAD = { tried: false, failed: false, far: { tried: false, failed: false } };

export class OperatorFigure {
  constructor(A, { zones = true, loadout = 'rifle', rigidSkin = false, near = false } = {}) {
    this.A = A;
    // (rigidSkin: his rifle, magazine, carbine, helmet and pack drawn as rigid skinned meshes, sharing his body's skinned
    // program, not a second copy of it unskinned: operator/rigidSkin.js; the Rig's, WP-RIGLOAD)
    this.rigidSkin = !!rigidSkin;
    this.loadout = loadout;
    // (unarmed: no weapon at all, fists up: hand-to-hand, ai/melee.js)
    this.weapon = loadout === 'torch' ? 'torch' : loadout === 'unarmed' ? 'fists' : 'primary';
    // the primary (setPrimary): the rifle, a shotgun, a pistol, the MG; the clips held its way (restyle)
    this.primaryKind = loadout === 'torch' ? 'torch' : 'rifle';
    this.styleKind = 'rifle';
    this.guns = {};
    this.armed = true;
    this.state = 'idle';
    this.shown = 'idle';
    this.twist = 0;
    this.aimAt = null;
    this.flashUntil = 0;
    this.autoFlash = true;
    this.clock = 0;
    const g = (this.group = new THREE.Group());
    g.userData.figure = this;
    const bones = {};
    BONES.forEach(([n, par]) => {
      const b = new THREE.Bone();
      b.name = n;
      b.position.copy(REST[n]).sub(par ? REST[par] : new THREE.Vector3());
      bones[n] = b;
      if (par) bones[par].add(b);
    });
    this.bones = bones;
    g.add(bones.root);
    g.updateMatrixWorld(true);
    const skel = (this.skel = new THREE.Skeleton(BONES.map((b) => bones[b[0]])));
    // (FEAT-494 WP-SKINNING: his skinning keeps its volume at the close and near rungs (operator/dqSkin.js): the switch,
    // the blend and his joints' bends written after his bones in the bone texture each time it is updated, so every
    // program and CPU skinning of his reads the same; rungAllows.dq the switch, linear till his rung is known. On the
    // WebGPU path too (WP-DQGPU: render/tslSkinDQ.js, the same blend in TSL from the same texture; skinGpu kept as which
    // renderer draws him))
    this.skinOn = () => this.rung <= RUNG.NEAR && !!this.rungAllows?.dq;
    dqSkeleton(skel, this.skinOn);
    const opMat = (this.mat = makeOperatorMaterial());
    // (WP-OPCOMPILE2: his near rung's program, without what only the close rung draws: rungMaterials puts it on his meshes)
    this.nearMat = makeOperatorNearMaterial(opMat);
    this.matNow = opMat;
    // (WP-SHADERCOST: his kit (rifle, magazine, carbine, helmet, pack) its own small program, not a second copy of his whole one: shader.js makeOperatorKitMaterial)
    const kitMat = (this.kitMat = makeOperatorKitMaterial(opMat));
    const person = new THREE.Group();
    person.name = 'person';
    g.add(person);
    this.lod = []; // [mesh, key in A, index or -1]: what setDetail swaps
    this.detail = true;
    A.person.forEach((geo, i) => {
      const m = new THREE.SkinnedMesh(geo, opMat);
      this.lod.push([m, 'person', i]);
      m.frustumCulled = false;
      m.castShadow = m.receiveShadow = true;
      // (WP-NOSCULPTHEAD: the old sculpted head (A.person[2]) never drawn: the ICT head at every rung (ictStep, farStep); its
      // mesh stays as his hair's, brows' and beard's scaffold, operator/hairGroom.js faceGeo)
      if (i === 2) m.visible = false;
      person.add(m);
      m.bind(skel, BIND_I);
      // (his shadow skinned as he is drawn: operator/dqSkin.js)
      m.customDepthMaterial = dqDepthMaterials().depth;
      m.customDistanceMaterial = dqDepthMaterials().distance;
    });
    // each frame, just before the body is drawn: full meshes near the camera, the low ones further off
    // (takes effect from the next frame; the shadow pass does not call it)
    this.autoDetail = true;
    // (and the kit he shows asked for, where his assets came body first: askKit)
    person.children[0].onBeforeRender = (r, s, cam) => {
      this.skinGpu = !!r?.isWebGPURenderer;
      if (this.autoDetail) this.detailFor(cam);
      if (this.A.loadKit && this.kitAll !== this.A) this.askKit();
    };
    this.sling = new THREE.SkinnedMesh(A.sling, opMat);
    this.sling.frustumCulled = false;
    this.sling.castShadow = true;
    person.add(this.sling);
    this.sling.bind(skel, BIND_I);
    const mk = (geo, key) => {
      const m = this.rigidSkin ? new RigidSkinnedMesh(geo, kitMat) : new THREE.Mesh(geo, kitMat);
      this.lod.push([m, key, -1]);
      m.castShadow = m.receiveShadow = true;
      return m;
    };
    const rifle = mk(A.rifle, 'rifle');
    rifle.name = 'rifle';
    bones.weapon.add(rifle);
    const mag = mk(A.mag, 'mag');
    mag.name = 'mag';
    bones.mag.add(mag);
    const helmet = new THREE.Group();
    helmet.name = 'helmet';
    helmet.add(mk(A.helmet, 'helmet'));
    A.cords.forEach((c) => helmet.add(new THREE.Mesh(c, A.black)));
    bones.head.add(helmet);
    const pack = new THREE.Group();
    pack.name = 'pack';
    pack.add(mk(A.pack, 'pack'));
    const ant = new THREE.Mesh(A.antenna, A.black);
    ant.castShadow = true;
    pack.add(ant);
    bones.chest.add(pack);
    // the secondary carbine, across the back
    const sec = mk(A.secondary, 'secondary');
    sec.name = 'secondary';
    sec.position.copy(A.slungPos);
    sec.quaternion.copy(A.slungQ);
    bones.chest.add(sec);
    // the plate carrier with its pouches: a skinned mesh of its own over the shirt (setArmour)
    const carrier = new THREE.SkinnedMesh(A.carrier, opMat);
    this.lod.push([carrier, 'carrier', -1]);
    carrier.name = 'carrier';
    carrier.frustumCulled = false;
    carrier.castShadow = carrier.receiveShadow = true;
    person.add(carrier);
    carrier.bind(skel, BIND_I);
    this.armour = true;
    // the knife (in its sheath on the right thigh until drawn) and the flash-bang on the belt
    const knife = A.knife.clone();
    knife.name = 'knife';
    bones.thighR.add((this.sheath = A.sheath.clone()));
    const flashBelt = A.flashbang.clone();
    flashBelt.position.copy(A.flashBelt.p);
    bones.hips.add(flashBelt);
    this.flashBelt = flashBelt;
    const flashHand = (this.flashHand = A.flashbang.clone());
    flashHand.position.copy(A.flashHand.p);
    flashHand.quaternion.copy(A.flashHand.q);
    flashHand.visible = false;
    bones.handR.add(flashHand);
    this.parts = { person, rifle, mag, helmet, pack, secondary: sec, knife, carrier };
    // (WP-OPCOMPILE2: a figure of a scene (render/enemies.js: near) starts on the near program till his first ladder step says
    // he is close; the tools' figures on the close one as before)
    if (near) this.rungMaterials(false);
    this.restParent = { rifle: bones.weapon, mag: bones.mag, helmet: bones.head, pack: bones.chest, secondary: bones.chest, knife: bones.thighR, sidePistol: bones.hips };
    // the sidearm: the carbine across the back (as always), or a pistol in its holster (setSidearm)
    this.sidearm = 'carbine';
    this.holdKnife(false);
    // the rope, while he rappels: anchor - guide hand - harness - brake hand - the tail
    const ropeM = mat('rope', { color: '#2f3527' });
    const ropeG = new THREE.CylinderGeometry(0.0055, 0.0055, 1, 6);
    this.rope = new THREE.Group();
    for (let i = 0; i < 4; i++) this.rope.add(new THREE.Mesh(ropeG, ropeM));
    this.rope.visible = false;
    this.rope.children.forEach((m) => (m.frustumCulled = false));
    g.add(this.rope);
    this.look = 0;
    this.bent = []; // [bone, undo] for the twist and look laid over the clip
    this.pitch = 0;
    // his face (faceAnim.js): blinks, the gaze, the brows, the mouth with speech, expressions; its pose
    // the material's uniforms themselves (no copy a frame). A soldier's eyes are behind his glasses.
    this.face = new FaceAnim({ seed: ++FACE_SEED * 7919, eyes: !!A.sailor });
    const FU = opMat.userData.garment;
    if (FU?.uFA) (FU.uFA.value = this.face.A), (FU.uFB.value = this.face.B), (FU.uFG.value = this.face.G);
    if (FU?.uFL) (FU.uFL.value = this.face.L), (FU.uFM.value = this.face.M); // (its life: PLAN3 ET, ladderStep)
    if (FU?.uFE) FU.uFE.value = this.face.E; // (the blush, the static age-wrinkle amount: FEAT-347)
    // (WP-SKINTONE: the blood's states, exert, cold, anger, fear, written by the face into his pigments' uniform: uHb[2], skinA6.js A6_VERT)
    if (opMat.userData.uHb) this.face.H = opMat.userData.uHb.value.subarray(8, 12);
    if (FU?.uFT) (FU.uFT.value = this.face.T), (FU.uFR.value = this.face.R); // (the tongue, the lips' own: FEAT-233 T3)
    this.faceLevel = -1;
    this.faceCloseUp = false; // (held in a close-up: everything, whatever the distance)
    this.lookTarget = null; // a world point his eyes (and, part of the way, his head) turn to: setLookAt
    this.headTurn = [0, 0, 0]; // [yaw, pitch, roll] his neck and head are turned (FEAT-351, sim/neckTurn.js)
    this.headPose = null; // a turn held over the look (setHeadPose: the Rig's sliders, a scene's or an agent's)
    this.clipSpeed = {};
    // the animation editor's adjustments (setAnimAdjust; operator/animAdjust.js): none, the clips as they are
    this.adjSet = null;
    this.adjC = null;
    this.adjLayer = null;
    this.adjPrev = null;
    this.adjE = [[null, null, 0], [null, null, 0]];
    this.rate0 = 1;
    if (loadout === 'torch') {
      // a flame trooper: the flame gun in place of the rifle, the tanks on his back
      rifle.visible = mag.visible = this.sling.visible = false;
      this.parts.torch = A.torchGun.clone();
      bones.weapon.add(this.parts.torch);
      this.parts.tanks = A.torchTanks.clone();
      bones.chest.add(this.parts.tanks);
      this.restParent.torch = bones.weapon;
      this.flames = [];
    }
    const hf = new THREE.Group();
    hf.position.copy(HEAD_FRAME).sub(REST.head);
    hf.rotation.set(P.rot.rx, P.rot.ry, 0, 'XYZ');
    bones.head.add(hf);
    // (the boom mic a group of its own in the head's frame: shown with a radio only. It had been the frame itself, and with
    // no radio everything on the frame went with it: the head jewellery (the pirate's gold hoop, FEAT-361 WP-PIRATEKIT2),
    // the hats and visors put on it)
    const micG = new THREE.Group();
    micG.name = 'mic';
    hf.add(micG);
    micG.add(new THREE.Mesh(A.mic, A.black));
    const foam = new THREE.Mesh(A.foam, A.black);
    foam.position.set(0.036, -0.059, 0.115);
    micG.add(foam);
    this.parts.mic = micG; // (the headset's boom mic: with a radio only, setLoadout; PLAN3 ET: a civilian's face had a soldier's mic before it)
    // the drone kit: the quadcopter (in the pack until taken out), goggles, controller
    // (from their files, DRONE_KIT: filled in once read; each in the frame it is shown in)
    this.drone = new THREE.Group();
    this.drone.visible = false;
    bones.drone.add(this.drone);
    this.props = [];
    this.goggles = new THREE.Group();
    this.goggles.visible = false;
    hf.add(this.goggles);
    this.ctrl = new THREE.Group();
    this.ctrl.position.set(0, 1.12 - REST.chest.y, 0.3);
    this.ctrl.rotation.x = -0.5;
    this.ctrl.visible = false;
    bones.chest.add(this.ctrl);
    const kit = () => {
      const D = objectModel(DRONE_KIT.drone);
      this.drone.add(D.group);
      this.props = [...D.nodes.values()];
      this.goggles.add(objectModel(DRONE_KIT.goggles, { shadows: false }).group);
      this.ctrl.add(objectModel(DRONE_KIT.ctrl, { shadows: false }).group);
    };
    if (Object.values(DRONE_KIT).every(objectFileReady)) kit();
    else loadObjectFiles(Object.values(DRONE_KIT)).then(kit);
    // thermal monocular (flipped down over the right eye) and the weapon light
    const thermal = (this.thermal = new THREE.Group());
    const tm = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.07, 12), A.black);
    tm.rotation.x = Math.PI / 2;
    tm.position.set(-0.032, 0.026, 0.135);
    const tl = new THREE.Mesh(new THREE.CircleGeometry(0.016, 12), new THREE.MeshBasicMaterial({ color: '#3cff8a' }));
    tl.position.set(-0.032, 0.026, 0.1);
    tl.rotation.y = Math.PI;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.05, 0.012), A.black);
    arm.position.set(-0.03, 0.06, 0.12);
    thermal.add(tm, tl, arm);
    thermal.visible = false;
    hf.add(thermal);
    this.headFrame = hf; // (night vision and other loadout parts on the head: setLoadout)
    this.lightOn = false;
    // the hand torch (ai/flashlight.js): in its pouch on the left of the belt, or in the left hand
    const tMat = mat('gunmetal', { color: '#1c1e21', rough: 0.45, wear: 0.2 });
    const torchBody = (tg) => {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.014, 0.15, 10), tMat);
      b.rotation.z = -Math.PI / 2;
      b.position.x = 0.02;
      const h = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.016, 0.04, 12), tMat);
      h.rotation.z = -Math.PI / 2;
      h.position.x = 0.11;
      tg.add(b, h);
      return tg;
    };
    const belt = (this.torchBelt = torchBody(new THREE.Group()));
    belt.rotation.z = Math.PI / 2;
    belt.position.set(0.2, -0.05, 0.1);
    bones.hips.add(belt);
    const held = (this.torchMesh = torchBody(new THREE.Group()));
    const lens = (this.torchLens = new THREE.Sprite(new THREE.SpriteMaterial({ map: A.flashTex, color: '#fff2c8', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })));
    lens.position.x = 0.135;
    lens.scale.setScalar(0.08);
    held.add(lens);
    held.visible = lens.visible = false;
    g.add(held);
    this.hasTorch = true;
    this.torchOut = false;
    this.torchOn = false;
    this.torchGrip = 'harries';
    this.torchBeam = makeBeam();
    g.add(this.torchBeam);
    // the grenade in the right hand while throwing
    const nade = (this.nade = new THREE.Group());
    nade.add(new THREE.Mesh(A.grenade, A.grenadeMat), new THREE.Mesh(A.grenadeFuse, A.black));
    nade.position.copy(V3(P.rw([0.285, -0.075, 0.035]))).sub(REST.handR);
    nade.visible = false;
    bones.handR.add(nade);
    // the shuriken in the right hand while throwing (weaponModel's star: steel, flat between his fingers)
    const star = (this.star = new THREE.Group());
    const starMesh = weaponModel('shuriken');
    if (starMesh) star.add(starMesh);
    star.position.copy(V3(P.rw([0.285, -0.075, 0.035]))).sub(REST.handR);
    star.visible = false;
    bones.handR.add(star);
    this.onShurikenRelease = null;
    // muzzle flash
    const fl = (this.flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: A.flashTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })));
    fl.position.copy(V3(P.rw([1.03, 0.045, 0]))).sub(REST.weapon);
    fl.scale.setScalar(0.22);
    fl.visible = false;
    bones.weapon.add(fl);
    // hit zones
    this.zones = zones ? figureZoneMeshes(bones, this) : [];
    this.mixer = new THREE.AnimationMixer(g);
    this.actions = {};
    // (each action made, and its clip baked, when first read: operatorClips; WP-SCULPTCACHE. swapClips puts its own in place)
    const keepAction = (k, a) => Object.defineProperty(this.actions, k, { value: a, enumerable: true, configurable: true, writable: true });
    for (const k in A.clips) {
      Object.defineProperty(this.actions, k, {
        enumerable: true,
        configurable: true,
        get: () => {
          const a = this.mixer.clipAction(A.clips[k]);
          if (ONCE[k.replace(/_[uk]$/, '')]) {
            a.setLoop(THREE.LoopOnce);
            a.clampWhenFinished = true;
          }
          keepAction(k, a);
          return a;
        },
        set: (a) => keepAction(k, a),
      });
    }
    this.mixer.addEventListener('finished', (e) => {
      if (e.action !== this.current || !ONCE[this.shown] || this.shown === 'die') return;
      const was = this.shown;
      if (was === 'deployDrone') {
        // the pack stays on the ground where he put it; he keeps flying
        this.group.parent?.attach(this.parts.pack);
        this.parts.pack.userData.onGround = true;
        this.droneStage = 'flying';
        this.resume = 'droneControl';
        this.play('droneControl', { fade: 0.2 });
        return;
      }
      if (was === 'drawSecondary' || was === 'drawPistol') {
        this.drawing = false;
        this.armed = true;
      }
      // the sidearm pistol back in its holster: empty-handed, the long gun where the next draw takes it
      if (was === 'holsterPistol') {
        this.stowHip(this.parts.sidePistol);
        this.unstowRifle();
        this.weapon = 'none';
      }
      // a weapon put away: empty-handed (the rifle on his back, the pistol in its holster, the
      // flame gun's wand on its clip) until he draws another
      if (was === 'holsterRifle' && HIP_SLOT[this.handling]) this.stowHip(this.weapon === 'torch' ? this.parts.torch : this.parts.rifle);
      if (was === 'holsterRifle' || was === 'sheathKnife') this.weapon = 'none';
      // the pack down on the ground in front of him (the flame gun's tanks and wand with it)
      // the pack on his back again
      if (was === 'packOn' && this.parts.pack?.userData.goingOn) {
        const pk = this.parts.pack;
        this.bones.chest.add(pk);
        pk.position.copy(pk.userData.rest.p);
        pk.quaternion.copy(pk.userData.rest.q);
        pk.userData.goingOn = false;
      }
      if (was === 'dropPack')
        for (const o of [this.parts.pack, this.parts.tanks])
          if (o && o.parent === this.bones.bag) {
            this.group.parent?.attach(o);
            o.userData.onGround = true;
          }
      if (was === 'holsterSecondary') {
        this.stowSecondary();
        this.unstowRifle();
        this.weapon = 'none';
      }
      if (was === 'rappelEnd') this.resume = this.state = 'idle';
      this.onFinished?.(was, this);
      if (this.shown !== was) return;
      const next = this.switching;
      this.switching = null;
      // switching weapons: the draw follows the put-away (it starts where that ended)
      if (next) this.play(next, { fade: 0, restart: true });
      // off the rope, the rifle comes back round from his back
      else if (was === 'rappelEnd' && this.weapon === 'primary' && this.parts.rifle.parent === this.bones.weapon) this.play('drawRifle', { fade: 0.1 });
      else this.play(this.resume || 'idle', { fade: 0.2 });
    });
    if (loadout === 'unarmed') {
      // no rifle, no carbine: nothing but his hands
      rifle.visible = mag.visible = this.sling.visible = sec.visible = false;
    }
    if (PRIMARY_MESH[loadout]) this.setPrimary(loadout);
    else this.restyle();
    this.play('idle', { fade: 0 });
  }
  /**
   * Whether he rests and walks calm (FEAT-495, WP-GOWN3: CALM_AS): his hands empty (no weapon out, no sword, nothing held for
   * close combat) and he is calm: calm set true (a civilian: render/enemies.js; a person from a picture: tools/personFromPicture.js),
   * or not set false and his kit the blank person's with nothing in his hands (setLoadout: calmKit). A soldier, armed or not, never.
   */
  calmNow() {
    if (this.calm === false || this.sword || this.ccHeld) return false;
    if (this.weapon !== 'fists' && this.weapon !== 'none') return false;
    return this.calm === true || !!this.calmKit;
  }
  /**
   * The clip actually played for a name: unarmed versions without a rifle, knife versions with
   * the knife out or empty-handed after putting a weapon away (weapon 'knife' or 'none').
   */
  clipName(name) {
    // a weapon the close-combat code has him hold (setCloseCombatWeapon): the knife's stance and stab, the pistol at gunpoint
    const cc = this.ccHeld && CC_AS[this.ccHeld]?.[name];
    if (cc) return cc;
    // a sword in his hands (setSword: a knight's, a samurai's): on guard, cuts, moving with it held at the ready
    if (this.weapon === 'fists' && this.sword && this.sword.userData.kind !== 'bow') {
      const n = SWORD_AS[name] ?? name;
      if (SWORD_MOVES[n]) return n + '_s';
      if (n !== name || /^sword/.test(n)) return n;
    }
    if (NO_UNARMED[name]) return name;
    // (FEAT-495, WP-GOWN3: a calm man's rest and walk, his hands empty: not the guard nor the soldier's stance)
    // (WP-SCRIPTRUN3: in a gown her rest and walk with her arms nearer her sides: gownIdle, gownWalk)
    if (CALM_AS[name] && this.calmNow()) return this.gait === 'gown' ? (name === 'walk' ? 'gownWalk' : 'gownIdle') : CALM_AS[name];
    if (this.weapon === 'fists') {
      // fists up: the guard for the aimed clips, the hand-to-hand clips themselves, else empty-handed
      const n = FIST_AS[name] ?? KNIFE_AS[name] ?? name;
      return NO_UNARMED[n] ? n : n + '_k';
    }
    if (this.weapon === 'knife' || this.weapon === 'none') {
      const n = KNIFE_AS[name] ?? name;
      return NO_UNARMED[n] ? n : n + '_k';
    }
    if (!this.armed) return (UNARMED_AS[name] ?? name) + '_u';
    if (this.weapon === 'torch') return TORCH_AS[name] ?? name;
    return name === 'flame' ? 'aim' : name;
  }
  /**
   * Deploy the drone from the backpack (needs the pack on his back); then he kneels at the
   * controls. The drone circles over droneTarget (a point; default: 8 m ahead).
   */
  deployDrone() {
    const pack = this.parts.pack;
    if (this.droneFly || pack.userData.pivot || pack.parent !== this.bones.chest || this.shown === 'die') return false;
    this.bones.bag.add(pack);
    pack.position.set(0, 0, 0);
    pack.quaternion.identity();
    this.droneStage = 'deploying';
    this.play('deployDrone', { fade: 0.25 });
    return true;
  }
  updateDrone(dt) {
    const a = this.current;
    const deploying = this.shown === 'deployDrone' && a;
    const at = deploying ? a.time : 0;
    if (deploying) {
      this.drone.visible = !this.droneFly && at > DRONE_T.show;
      this.goggles.visible = at > DRONE_T.goggles;
      this.ctrl.visible = at > DRONE_T.controller;
      if (!this.droneFly && at >= DRONE_T.launch && this.group.parent) {
        // lift-off: from here on it flies on its own
        const scene = this.group.parent;
        this.group.updateMatrixWorld(true);
        scene.attach(this.drone);
        this.droneFly = { t: 0, start: this.drone.position.clone(), ang: 0, v: new THREE.Vector3() };
        this.onDroneLaunch?.(this);
      }
    } else if (this.shown === 'droneControl' || this.shown === 'droneScout') {
      this.goggles.visible = this.ctrl.visible = true;
    } else this.goggles.visible = this.ctrl.visible = false;
    const F = this.droneFly;
    if (!F) return;
    F.t += dt;
    const d = this.drone;
    for (const pr of this.props) pr.rotation.y += dt * (F.down ? 0 : 60);
    if (this.shown === 'die' || F.down) {
      // the pilot is down: it falls
      F.down = true;
      F.v.y -= 9.81 * dt;
      d.position.addScaledVector(F.v, dt);
      const gy = this.group.position.y;
      if (d.position.y < gy) {
        d.position.y = gy;
        F.v.set(0, 0, 0);
      }
      return;
    }
    if (F.t < 0.6) return; // spinning up on the ground
    const g = this.group.position;
    const T = this.droneTarget ?? new THREE.Vector3(g.x + Math.sin(this.group.rotation.y) * 8, g.y, g.z + Math.cos(this.group.rotation.y) * 8);
    let goal;
    let vmax = 4;
    if (F.t < 2.6) goal = F.start.clone().setY(g.y + 0.1 + 3.4 * sm01((F.t - 0.6) / 2));
    else if (this.droneGoal) {
      // scouting: straight to the next search point, higher and faster
      goal = this.droneGoal.clone().setY(g.y + 6);
      vmax = 6;
    } else {
      F.ang += dt * 0.55;
      goal = new THREE.Vector3(T.x + Math.cos(F.ang) * 3.5, g.y + 4, T.z + Math.sin(F.ang) * 3.5);
    }
    const want = goal.sub(d.position);
    const sp = Math.min(vmax, want.length() * 1.5);
    const vt = want.normalize().multiplyScalar(sp);
    F.v.lerp(vt, Math.min(1, dt * 2));
    d.position.addScaledVector(F.v, dt);
    // banks into its motion, nose along it
    const hv = Math.hypot(F.v.x, F.v.z);
    if (hv > 0.2) d.rotation.y += Math.atan2(Math.sin(Math.atan2(F.v.x, F.v.z) - d.rotation.y), Math.cos(Math.atan2(F.v.x, F.v.z) - d.rotation.y)) * Math.min(1, dt * 3);
    d.rotation.x = Math.min(0.35, hv * 0.08);
  }
  /** Has he a carbine on his back to draw? */
  get hasSecondary() {
    if (this.sidearm === 'pistol') return this.parts.sidePistol?.parent === this.bones.hips && !this.parts.sidePistol.userData.pivot;
    if (this.sidearm === 'none') return false;
    return this.parts.secondary.parent === this.bones.chest && !this.parts.secondary.userData.pivot;
  }
  /**
   * His sidearm (ai/loadout.js kit.sidearm): 'carbine' (the compact carbine across his back, as
   * always), 'pistol' (a pistol in a holster on the right thigh: drawn with drawPistol, held and
   * fired as a pistol, its own reload) or 'none'. The 'secondary' of switchWeapon and the AI.
   */
  setSidearm(kind = 'carbine') {
    if (kind === this.sidearm) return this;
    const P = this.parts, W = this.bones.weapon;
    // (not while one is in his hands)
    if (this.weapon === 'secondary' && (P.secondary.parent === W || P.sidePistol?.parent === W)) return this;
    this.sidearm = kind;
    P.secondary.visible = kind === 'carbine' && this.loadout !== 'unarmed';
    if (kind === 'pistol' && !P.sidePistol) {
      const g = new THREE.Group();
      g.name = 'sidePistol';
      const src = this.A.guns?.pistol;
      if (src) g.add(src.clone());
      P.sidePistol = g;
      if (this.pistolLook) ((this.pistolLookOn = null), this.setPistolLook(this.pistolLook));
    }
    if (P.sidePistol && !P.sidePistol.userData.pivot) {
      if (kind === 'pistol' && P.sidePistol.parent !== this.bones.hips) {
        const H = holstered();
        this.bones.hips.add(P.sidePistol);
        P.sidePistol.position.copy(H.p);
        P.sidePistol.quaternion.copy(H.q);
      }
      P.sidePistol.visible = kind === 'pistol';
    }
    return this;
  }
  /**
   * His pistol's look (WP-REBASE: a kit from the blank person carries his own, the pirate's flintlock; ai/agentKit.js
   * PISTOLS): its library object (id) in the pistol's frame (rifle-local, as the 9 mm is drawn: RL_BASIS), in place of
   * the 9 mm, in its holster and in his hand; null: the 9 mm. It fights as the loadout's pistol.
   */
  setPistolLook(id = null) {
    this.pistolLook = id;
    const g = this.parts.sidePistol;
    if (!g || this.pistolLookOn === id) return this;
    this.pistolLookOn = id;
    const nine = g.children.find((c) => c.name === 'pistol');
    for (const c of [...g.children]) if (c.userData.pistolLook) g.remove(c);
    if (nine) nine.visible = !id;
    if (id) {
      const m = kitObjectModel(id);
      m.userData.pistolLook = true;
      m.quaternion.setFromRotationMatrix(RL_BASIS);
      g.add(m);
    }
    return this;
  }
  /** Reach back and draw the carbine (when the rifle is gone). */
  drawSecondary() {
    if (!this.hasSecondary || this.weapon === 'secondary' || this.shown === 'die') return false;
    this.play('drawSecondary', { fade: 0.15 });
    return this.weapon === 'secondary';
  }
  /**
   * Switch weapons: put the one in his hands away (the rifle onto his back, the carbine back over
   * the shoulder, the knife into its sheath), then draw the other. to: 'rifle' | 'secondary' |
   * 'knife'. Returns the time it takes (s; SWITCH_TIME[to] when he had another weapon in his hands),
   * 0 when he cannot (he has it already, it is gone, he is down, or a flame trooper).
   */
  switchWeapon(to) {
    const want = to === 'rifle' || to === 'primary' ? 'primary' : to;
    const pistol = this.sidearm === 'pistol';
    const draw = { primary: 'drawRifle', secondary: pistol ? 'drawPistol' : 'drawSecondary', knife: 'drawKnife', fists: 'fistsUp' }[want];
    const P = this.parts, W = this.bones.weapon;
    // (a flame trooper's primary is the flame gun: its wand onto the clip at his side and back)
    const torch = this.loadout === 'torch';
    const have = torch && want === 'primary' ? 'torch' : want;
    if (!draw || this.shown === 'die' || have === this.weapon) return 0;
    if (this.loadout === 'unarmed' && want !== 'fists') return 0;
    if (want === 'secondary' && this.sidearm === 'none') return 0;
    if (want !== 'fists' && P[have === 'primary' ? 'rifle' : have === 'secondary' && pistol ? 'sidePistol' : have]?.userData.pivot) return 0;
    if (torch && have === 'torch' && P.torch.parent !== W && P.torch.parent !== this.bones.hips) return 0; // (it went with the tanks)
    const put = this.weapon === 'knife' ? 'sheathKnife'
      : this.weapon === 'secondary' && P.sidePistol?.parent === W ? 'holsterPistol'
      : this.weapon === 'secondary' && P.secondary.parent === W ? 'holsterSecondary'
      : this.weapon === 'primary' && this.armed && P.rifle.parent === W ? 'holsterRifle'
      : this.weapon === 'torch' && P.torch?.parent === W ? 'holsterRifle' : null;
    const dur = (n) => (this.actions[n] ?? this.actions[n + '_k'])?.getClip().duration ?? this.A.clips[n].duration;
    this.play(put ?? draw, { fade: 0.15, restart: true });
    if (put) this.switching = draw;
    return (put ? dur(put) : 0) + dur(draw);
  }
  /**
   * Before a weapon clip: the weapons where the clip needs them (on the weapon bone, slung on the
   * chest, the knife in its sheath). Returns the clip to play, or null when he cannot.
   */
  arrange(name) {
    const P = this.parts, W = this.bones.weapon;
    const torch = this.loadout === 'torch';
    // (the sidearm a pistol: the carbine's draw and put-away are the holster's)
    if (this.sidearm === 'pistol' && name === 'drawSecondary') name = 'drawPistol';
    if (this.sidearm === 'pistol' && name === 'holsterSecondary') name = 'holsterPistol';
    // (anything else in his hands: the sidearm pistol back into its holster first, where it is)
    const pistolOut = P.sidePistol?.parent === W;
    if (pistolOut && (name === 'drawRifle' || name === 'drawKnife' || name === 'fistsUp')) {
      this.stowHip(P.sidePistol);
      this.unstowRifle();
    }
    switch (name) {
      case 'drawPistol': {
        const sp = P.sidePistol;
        if (!sp || sp.userData.pivot || (sp.parent !== this.bones.hips && sp.parent !== W)) return null;
        // the long gun on his back (where holsterRifle left it), the pistol from the holster onto the weapon bone
        this.stowSecondary();
        this.stowRifle();
        this.unstowHip(sp);
        this.weapon = 'secondary';
        this.armed = true;
        this.drawing = true;
        return name;
      }
      case 'holsterPistol':
        return this.weapon === 'secondary' && pistolOut ? name : null;
      case 'holsterRifle':
        if (this.weapon === 'secondary' && pistolOut) return 'holsterPistol';
        if (this.weapon === 'secondary') return P.secondary.parent === W ? 'holsterSecondary' : null;
        if (this.weapon === 'torch') return P.torch?.parent === W ? name : null;
        return !torch && this.weapon === 'primary' && this.armed && P.rifle.parent === W ? name : null;
      case 'holsterSecondary':
        return this.weapon === 'secondary' && P.secondary.parent === W ? name : null;
      case 'drawRifle':
        if (torch) {
          // the flame gun's wand off its clip at his side
          if (P.torch.userData.pivot || (P.torch.parent !== W && P.torch.parent !== this.bones.hips)) return null;
          this.stowSecondary();
          this.unstowHip(P.torch);
          this.weapon = 'torch';
          this.armed = true;
          return name;
        }
        if (P.rifle.userData.pivot) return null;
        this.stowSecondary();
        this.unstowRifle();
        this.unstowHip(P.rifle);
        this.weapon = 'primary';
        this.armed = true;
        return name;
      case 'drawSecondary':
        if (P.secondary.userData.pivot) return null;
        if (P.secondary.parent !== W) {
          // it rides on the weapon bone from the start: the clip begins with that bone in the slung pose
          this.stowRifle();
          W.add(P.secondary);
          P.secondary.position.set(0, 0, 0);
          P.secondary.quaternion.identity();
        }
        this.weapon = 'secondary';
        this.drawing = true;
        return name;
      case 'drawKnife':
        if (torch || P.knife.userData.pivot) return null;
        if (P.secondary.parent === W) {
          this.stowSecondary();
          this.unstowRifle();
        }
        this.weapon = 'knife';
        return name;
      case 'sheathKnife':
        return this.weapon === 'knife' ? name : null;
      case 'fistsUp':
        // hand-to-hand: the carbine back over the shoulder, the rifle on his back
        if (P.secondary.parent === W) {
          this.stowSecondary();
          this.unstowRifle();
        }
        this.weapon = 'fists';
        return name;
    }
    return name;
  }
  /** A weapon put away into its holster on the hip, or its clip at the side (HIP_SLOT): onto the hips, where the put-away left it. */
  stowHip(obj) {
    if (!obj || obj.parent !== this.bones.weapon) return;
    this.group.updateMatrixWorld(true);
    this.bones.hips.attach(obj);
  }
  /** Out of the holster (or off its clip) onto the weapon bone again. */
  unstowHip(obj) {
    if (!obj || obj.parent !== this.bones.hips) return;
    this.bones.weapon.add(obj);
    obj.position.set(0, 0, 0);
    obj.quaternion.identity();
  }
  /**
   * Drop the weapon in his hands (whatever it is: the rifle, shotgun, pistol or machine gun, the
   * carbine, the knife, the flame gun's wand): it leaves his hands DROP_T into the clip and falls
   * as a rigid body (physics, under scene); he is bare-handed after it (fists up). Returns
   * whether he does.
   */
  dropWeapon(physics, scene) {
    const part = { primary: 'rifle', secondary: this.parts.sidePistol?.parent === this.bones.weapon ? 'sidePistol' : 'secondary', knife: 'knife', torch: 'torch' }[this.weapon];
    if (!part || this.shown === 'die' || !this.parts[part] || this.parts[part].userData.pivot) return false;
    this.play('dropWeapon', { fade: 0.12, restart: true });
    this.dropping = { part, physics, scene };
    return true;
  }
  /**
   * Pick dropped gear up (names: 'rifle', 'secondary', 'knife', 'torch', 'helmet', 'pack'): bent
   * down, both hands for a long gun or the pack, one hand for a pistol, the knife or the helmet;
   * or (o.roll) in a forward roll over it. It is his again at the grab (PICK_T). Returns the clip,
   * or false (nothing of that lying about).
   */
  pickUp(names = ['rifle'], o = {}) {
    const P = this.parts;
    names = names.filter((n) => P[n]?.userData.pivot || (P[n]?.userData.onGround && n === 'pack'));
    if (!names.length || this.shown === 'die') return false;
    const small = names.every((n) => n === 'knife' || n === 'helmet' || (n === 'rifle' && this.primaryKind === 'pistol'));
    const clip = o.roll ? 'rollPickup' : small ? 'pickupOne' : 'pickup';
    this.play(clip, { restart: true, fade: 0.15, speed: o.speed });
    this.picking = { names, clip };
    return clip;
  }
  /**
   * The pack off: unstrapped (the chest and waist buckles, the right shoulder strap, then the
   * left), swung round to the front and lowered to the ground in front of him; it stays there.
   * A flame trooper's tanks come off with it (the wand with them).
   */
  dropPack() {
    const pack = this.parts.pack, bag = this.bones.bag;
    if (this.droneFly || pack.userData.pivot || pack.parent !== this.bones.chest || this.shown === 'die') return false;
    // (where it sits on his back: it goes back there, takePack)
    pack.userData.rest ??= { p: pack.position.clone(), q: pack.quaternion.clone() };
    bag.add(pack);
    pack.position.set(0, 0, 0);
    pack.quaternion.identity();
    const tanks = this.parts.tanks;
    if (tanks && tanks.parent === this.bones.chest) {
      bag.add(tanks);
      tanks.position.set(0, 0, 0);
      tanks.quaternion.identity();
      const wand = this.parts.torch;
      if (wand && !wand.userData.pivot) {
        this.group.updateMatrixWorld(true);
        tanks.attach(wand);
        if (this.weapon === 'torch') this.weapon = 'fists';
      }
    }
    this.play('dropPack', { fade: 0.2, restart: true });
    return true;
  }
  /** The pack he set down picked up and put back on (sim/acts.js): into his hands, onto his back at the clip's end. */
  takePack() {
    const pack = this.parts.pack, bag = this.bones.bag;
    if (!pack.userData.onGround || !pack.userData.rest) return false;
    bag.attach(pack);
    pack.position.set(0, 0, 0);
    pack.quaternion.identity();
    pack.userData.onGround = false;
    pack.userData.goingOn = true;
    this.play('packOn', { fade: 0.2, restart: true });
    return true;
  }
  /** The rifle (with its magazine) onto his back while the carbine is in his hands. */
  stowRifle() {
    const { rifle, mag } = this.parts;
    if (rifle.parent !== this.bones.weapon) return;
    rifle.add(mag);
    mag.position.copy(MGRAB).sub(REST.weapon);
    mag.quaternion.identity();
    mag.scale.set(1, 1, 1);
    this.bones.chest.add(rifle);
    rifle.position.copy(this.A.slung2Pos);
    rifle.quaternion.copy(this.A.slung2Q);
  }
  /** The rifle back on the weapon bone (and the magazine on its own). */
  unstowRifle() {
    const { rifle, mag } = this.parts;
    if (rifle.parent !== this.bones.chest) return;
    this.bones.weapon.add(rifle);
    rifle.position.set(0, 0, 0);
    rifle.quaternion.identity();
    this.bones.mag.add(mag);
    mag.position.set(0, 0, 0);
    mag.quaternion.identity();
    mag.scale.set(1, 1, 1);
  }
  /** The carbine back across his back. */
  stowSecondary() {
    const sec = this.parts.secondary;
    if (sec.parent !== this.bones.weapon) return;
    this.bones.chest.add(sec);
    sec.position.copy(this.A.slungPos);
    sec.quaternion.copy(this.A.slungQ);
  }
  /**
   * His looks as designed in the Rig (ai/agents.js LOOKS): his clothes by patterns, his skin's tone, his hair (short,
   * long, a ponytail, a beard) and its colour, tattoos on his forearms. null: none. (FEAT-273 WP-OLDLOOKS: his older
   * clothing colour, chains and rope are garments and kit now, ai/oldLooks.js: drawn as those.) A side's colour over the
   * camouflage (ai/friendlyFire.js teamLooks: team, teamAmount) only when it is given: else what he is deployed as keeps
   * its own (a knight's tabard: setOutfit), so call it after setOutfit.
   */
  /**
   * His face as sculpted (sim/faceSculpt.js, his looks' `face`; the woman's head when his body is the
   * woman's and his face does not say otherwise): the material's uFX set (no program of its own, no mesh);
   * `faceFX` kept for his hair's shells (hairGroom.js: his brows and beard follow it). face: a face to
   * show in place of his looks' (the Rig's Face tab, live). rebuild: his hair made again if it changed.
   */
  applyFace(rebuild = true, face = undefined) {
    // (seed: his ICT head's own irregular shape by his looks' seed or name, FEAT-290, ictHead.js irregularOf; a figure
    // with neither keeps the plain head, shared with every such figure)
    // (age: his looks' age, the head's sagging and the asymmetry's seed, FEAT-349: sim/headShape.js shapeValues)
    const ctx = { woman: this.body?.preset === 'woman', seed: this.looks?.seed ?? this.looks?.name ?? null, age: Number.isFinite(this.looks?.age) ? this.looks.age : null };
    // (FEAT-455, WP-AGESKIN: his age's thinning over his face's sliders, sim/ageLook.js ageFace: the lips, brows and lashes
    // thinner, the corners down, the lids hooded, the neck's cords; the same face when young, so its key and caches stay)
    // (kept while his face and age are the same: one object, as the face's own was)
    const raw = face !== undefined ? face : this.looks?.face ?? null, AM = this.ageFaceMemo;
    const f = AM && AM.raw === raw && AM.age === ctx.age ? AM.f : (this.ageFaceMemo = { raw, age: ctx.age, f: ageFace(raw, ctx.age) }).f;
    // (what the ICT head is built for: his face as shown, the Rig's live one too)
    this.faceNow = f;
    this.faceCtxNow = ctx;
    const U = this.mat?.userData?.garment?.uFX;
    this.faceFX = faceUniforms(f, ctx, U?.value ?? this.faceFX ?? undefined);
    this.faceKeyNow = faceKey(f, ctx);
    // (FEAT-349 WP-PERSONBODY: the head's region moves on the old sculpted head's mesh too, his hair's scaffold: garment.js uHS)
    const HSU = this.mat?.userData?.garment?.uHS;
    if (HSU) headShapeUniforms(f, ctx, HSU.value);
    if (rebuild && this.hair && this.hair.faceKey !== this.faceKeyNow) this.hair.rebuild();
    // (his teeth close up, FEAT-233 T2: his set laid on the arch, his sliders' missing teeth, shade and gaps over it (FEAT-376: his
    // seed's crooked and uneven teeth and his own turned, shifted, tipped, longer: sim/teethVary.js toothMoves; WP-HUMANTEETH his
    // missing molars, missingBack); no set, or
    // not read yet: a human's; operator/faceTeeth.js)
    const G = this.mat?.userData?.garment;
    if (G?.uTE) teethUniforms(f?.teeth ? teethSet(f.teeth) : null, { missing: Array.isArray(f?.missing) ? f.missing : null, missingBack: Array.isArray(f?.missingBack) ? f.missingBack : null, shade: Number.isFinite(f?.teethShade) ? faceValue(f, 'teethShade') : null, gap: Number.isFinite(f?.teethGap) ? faceValue(f, 'teethGap') : null, moves: toothMoves(f, ctx, null) }, G.uTE.value, G.uTP.value);
    // (his teeth set not read yet, people/body/teethSet.js: his face again once it is, if it still names it)
    if (f?.teeth && !teethSetReady(f.teeth)) loadTeethSet(f.teeth).then(() => (face !== undefined ? face : this.looks?.face)?.teeth === f.teeth && this.applyFace(rebuild, face), () => {});
    // (his tongue set, FEAT-233 T9, people/body/tongueSet.js: its shape, colour and wetness in uTE[36..37] (none: a human's, all 0); its
    // motions' timing for tongueMotion; not read yet: a human's, his face again once it is)
    this.tongueSetNow = f?.tongue ? tongueSet(f.tongue) : null;
    if (G?.uTE) packTongue(this.tongueSetNow, G.uTE.value, TONGUE_TE);
    // (its colour and wetness on his ICT head's tongue too, FEAT-286: its own uTE, the shape moved on the CPU, ictHead.js)
    const IU = this.ictMat?.userData?.U?.uTE?.value;
    if (G?.uTE && IU) IU.set(G.uTE.value.subarray(TONGUE_TE + 4, TONGUE_TE + 8), TONGUE_TE + 4);
    if (this.face?.tm) this.face.tm.set = this.tongueSetNow ?? HUMAN_TONGUE;
    if (f?.tongue && !tongueSetReady(f.tongue)) loadTongueSet(f.tongue).then(() => (face !== undefined ? face : this.looks?.face)?.tongue === f.tongue && this.applyFace(rebuild, face), () => {});
    // (his head preset, FEAT-248, objects/headPreset.js: not read yet, his face again once it is, if it still names it)
    if (f?.head && !headPresetReady(f.head)) loadHeadPreset(f.head).then(() => (face !== undefined ? face : this.looks?.face)?.head === f.head && this.applyFace(rebuild, face), () => {});
    // (his ICT head, AAA-1 A5: its identity by his sliders; its own copy of them, the ones the identity carries zeroed)
    this.ictHead?.setFace(f, ctx);
    if (this.ictMat) {
      const X = this.ictMat.userData.uFX.value, D = ictHeadReady();
      X.set(this.faceFX);
      if (D) for (const [k, slot] of Object.entries(ICT_SLIDERS)) if (ictCarries(D, k)) X[slot] = 0;
    }
    // (FEAT-350: his make-up and marks, operator/faceMakeup.js: the uniform, his pimples and warts on his ICT head at rest)
    const ih = this.ictHead ?? this.ictNear;
    applyMakeup(this, f, ctx, ih?.H ? { H: ih.H, D: ictHeadReady() } : null);
    // (FEAT-376: his braces on his own ICT head's teeth, operator/teethBraces.js)
    wearBraces(this, f);
    return this;
  }
  /**
   * His head (AAA-1 step A5, WP-HEAD; FEAT-248; WP-NOSCULPTHEAD, FEAT-373: the only head since the user's "remove the old
   * sculpted head", 2026-12-30): the ICT-FaceKit head of real proportions (operator/ictHead.js) at every rung: the close rung
   * his own moving copy, the near rung a still copy shared by every figure of his face, his far meshes (and wherever its
   * files are not read yet) its far rung, decimated with its look baked (operator/ictFar.js). Attaches his own copy now.
   * kind: none, 'ict', or an old save's or link's 'sculpted': the ICT head all the same. → a Promise of his own copy.
   */
  setHeadModel(kind = null) {
    this.headModel = 'ict';
    return loadIctHead().then((D) => {
      if (!this.gone && !this.ictHead) this.attachIct(D);
      return this.ictHead;
    });
  }
  /** (dispose's) the ICT head off him: his own copy freed, the shared ones (the near copy, the far rung) let go. */
  dropIct() {
    if (this.ictMesh) {
      this.showIct(false);
      this.ictMesh.parent?.remove(this.ictMesh);
    }
    this.mhET?.dispose();
    this.mhET = null;
    this.ictHead?.dispose();
    ictRelease(this.ictNear);
    ictRelease(this.ictNearKept);
    ictFarRelease(this.ictFar);
    farFaceRelease(this.farFace);
    this.ictNearMat?.dispose();
    this.ictHead = this.ictNear = this.ictNearKept = this.ictFar = this.ictMesh = this.ictMat = this.ictFarMat = this.ictNearMat = this.farFace = null;
  }
  /**
   * (WP-PORTRAIT) His eyes' fronts in the world (the left, the right; L, R filled): the depth of field's autofocus
   * (render/depthOfField.js eyeFocus). → [L, R], or null without a head bone.
   */
  eyesWorld(L = new THREE.Vector3(), R = new THREE.Vector3()) {
    const hb = this.bones?.head;
    if (!hb) return null;
    L.copy(_eyeFront[0]).applyMatrix4(hb.matrixWorld);
    R.copy(_eyeFront[1]).applyMatrix4(hb.matrixWorld);
    return [L, R];
  }
  /** His head's model: the ICT head (WP-NOSCULPTHEAD: the only one; kept for the pages and tools that ask). */
  headModelNow() {
    return 'ict';
  }
  /**
   * The body his ICT head goes into: the mesh he is drawn with close up (his bake of his build's muscle and fat, the bare
   * body under his clothes: FEAT-307, the neck was fitted to the unbaked body), else his assets' own.
   */
  ictBody() {
    const m = this.lod?.find(([, k, i]) => k === 'person' && i === 0)?.[0];
    return this.detail && m?.geometry?.getAttribute('aG') ? m.geometry : this.A.person?.[0] ?? null;
  }
  /** (farStep's) the body his far rung goes into: the mesh he is drawn with now (his low meshes far off), else his assets' own. */
  farBody() {
    return this.lod?.find(([, k, i]) => k === 'person' && i === 0)?.[0]?.geometry ?? this.A.person?.[0] ?? null;
  }
  /** (attachIct's, the shared copy's, the far rung's) what the ICT head is built from for him: his skeleton's indices, his body's (body: ictBody's) bind positions for the neck's fit (his trunk's vertices only: aG.x 0, rig.js skinWeights; not his arms') and its skin (the neck's foot skinned as it), his face. */
  ictSpec(body = this.ictBody()) {
    const G = body?.getAttribute('aG')?.array, I = body?.getAttribute('skinIndex')?.array, W = body?.getAttribute('skinWeight')?.array;
    return { BI, bodyPos: body?.getAttribute('position')?.array ?? null, bodyKeep: G ? (i) => G[i * 2] < 0.5 : null, bodySkin: I && W ? { SI: I, SW: W, id: body.getAttribute('aId')?.array ?? null, ...seamOf(body) } : null, face: this.faceNow ?? this.looks?.face ?? null, ctx: this.faceCtxNow ?? {} };
  }
  /** (setHeadModel's, updateFace's) the ICT head built for him: his own moving copy, the mesh (a sibling of his material) on his skeleton. */
  attachIct(D) {
    this.ictOwnIdle = 0;
    // (his body changed since his own was built: the neck fitted again; WP-DISPLACE: or the tier's subdivision, figureLadder.subdiv
    // by his close rung (render/people.js rungAllows): his own made again refined or not, a geometry swap)
    const sub = this.rungAllows?.subdiv ?? 0;
    if (this.ictHead && (this.ictHead.bodyPos !== (this.ictBody()?.getAttribute('position')?.array ?? null) || this.ictHead.subdiv !== (sub > 0 ? 1 : 0))) {
      this.ictHead.dispose();
      this.ictHead = null;
    }
    if (this.ictHead && this.ictMesh?.geometry === this.ictHead.geometry) return this.ictHead;
    if (!this.ictHead) this.ictHead = new IctHead(D, { ...this.ictSpec(), subdiv: sub });
    this.ictMeshOn(this.ictHead.geometry);
    this.applyFace(false);
    return this.ictHead;
  }
  /**
   * (attachIct's, updateFace's) the ICT mesh drawing a geometry (his own, or the near rung's shared copy); made once. far: his far
   * rung's, drawn with the far head's material (shader.js makeOperatorFarHeadMaterial: his far-face bake read; WP-FARFACE), else
   * the head's own.
   */
  ictMeshOn(geo, far = false) {
    if (!this.ictMesh) {
      this.ictMat = makeOperatorHeadMaterial(this.mat);
      const m = (this.ictMesh = new THREE.SkinnedMesh(geo, this.ictMat));
      m.name = 'ictHead';
      // (WP-FACELIGHT: his head carries the key's close map round it, his group drawn into it: render/figureShadow.js)
      figureShadowHead(m, this.group);
      m.frustumCulled = false;
      m.castShadow = m.receiveShadow = true;
      m.visible = false;
      this.group.getObjectByName('person').add(m);
      m.bind(this.skel, BIND_I);
      m.customDepthMaterial = dqDepthMaterials().depth;
      m.customDistanceMaterial = dqDepthMaterials().distance;
      this.ictOn = false;
    } else if (this.ictMesh.geometry !== geo) this.ictMesh.geometry = geo;
    // (WP-OPCOMPILE2: off the close rung his head's near sibling, as his body's: rungMaterials)
    const mat = far ? (this.ictFarMat ??= makeOperatorFarHeadMaterial(this.ictMat)) : this.matNow === this.nearMat ? (this.ictNearMat ??= makeOperatorNearMaterial(this.ictMat)) : this.ictMat;
    if (this.ictMesh.material !== mat) this.ictMesh.material = mat;
  }
  /**
   * (updateFace's) which ICT head he wears this frame: lv the face's level (2 his own, moving), detail whether he is drawn
   * whole (else his far meshes: the far rung, farStep); the files read once for every figure, the far rung meanwhile and
   * where they cannot be read. → whether the ICT head shows.
   */
  ictStep(lv, dt) {
    const D = ictHeadReady();
    if (!D && !ICT_LOAD.tried) (ICT_LOAD.tried = true), loadIctHead().catch((e) => ((ICT_LOAD.failed = true), (ICT_LOAD.error = String(e?.message ?? e))));
    if (!this.detail || !D) return this.farStep(D, dt);
    // (back from the far rung: the near copy he wore before it, if it is still his face's)
    if (!this.ictNear && this.ictNearKept) (this.ictNear = this.ictNearKept), (this.ictNearKept = null), (this.ictNearIdle = 0);
    if (lv === 2) this.attachIct(D);
    else {
      // (his own kept a while after the close rung, then freed; meanwhile, or without it, the shared still copy)
      // (the shared copy taken before his own is let go: the same rest head, not freed and made again)
      const expired = this.ictHead && (this.ictOwnIdle = (this.ictOwnIdle ?? 0) + dt) > ICT_USE.ownKeep;
      if (this.ictHead && !expired) this.ictMeshOn(this.ictHead.geometry);
      else if (ICT_USE.nearCopy) {
        const key = ictFaceKey(this.faceNow, this.faceCtxNow) + '|' + (this.ictBody()?.uuid ?? '');
        if (!this.ictNear || this.ictNearKey !== key) {
          const old = this.ictNear;
          this.ictNear = ictRest(D, this.ictSpec());
          this.ictNearKey = key;
          ictRelease(old);
          this.ictMeshOn(this.ictNear.near);
          this.applyFace(false);
        } else this.ictMeshOn(this.ictNear.near);
        if (expired) (this.ictHead.dispose(), (this.ictHead = null));
      } else {
        if (expired) (this.ictHead.dispose(), (this.ictHead = null));
        return this.farStep(D, 0);
      }
    }
    if (!this.ictOn) this.showIct(true);
    return true;
  }
  /**
   * (ictStep's) his far rung (WP-NOSCULPTHEAD, operator/ictFar.js): past the near rung (his low meshes), and before the ICT
   * head's files are read, the ICT head decimated with its look baked, in place of the old sculpted head. His own identity
   * once the files are in (built at most rules build.perFrame a frame across all figures: the default man's meanwhile),
   * shared by every figure of his face and body. His own moving copy freed after head.ownKeep s as at the near rung; the
   * near copy put by (his hair fits to the head he wears, operator/hairGroom.js ictRest) and let go after head.ownKeep s.
   * → whether a head shows (false: the far rung's bake not read yet, or unreadable).
   */
  farStep(D, dt) {
    if (this.ictHead && (this.ictOwnIdle = (this.ictOwnIdle ?? 0) + dt) > ICT_USE.ownKeep) (this.ictHead.dispose(), (this.ictHead = null));
    if (this.ictNear) {
      if (this.ictNearKept && this.ictNearKept !== this.ictNear) ictRelease(this.ictNearKept);
      (this.ictNearKept = this.ictNear), (this.ictNear = null), (this.ictNearIdle = 0);
    }
    if (this.ictNearKept && (this.ictNearIdle = (this.ictNearIdle ?? 0) + dt) > ICT_USE.ownKeep) (ictRelease(this.ictNearKept), (this.ictNearKept = null));
    const F = ictFarReady();
    if (!F) {
      const L = ICT_LOAD.far;
      if (!L.tried) (L.tried = true), loadIctFar().catch((e) => ((L.failed = true), (L.error = String(e?.message ?? e))));
      if (this.ictOn) this.showIct(false);
      return false;
    }
    const body = this.farBody(), cap = farCapOf(this.looks), face = this.faceNow ?? this.looks?.face ?? null, ctx = this.faceCtxNow ?? {};
    const ready = face?.head ? headPresetReady(face.head) : 0;
    let M = this.farMemo;
    if (!M || M.face !== face || M.ctx !== ctx || M.body !== body || M.cap !== cap || M.D !== D || M.ready !== ready) {
      const spec = { ...this.ictSpec(body), cap };
      M = this.farMemo = { face, ctx, body, cap, D, ready, spec, key: ictFarKey(F, D, spec) };
    }
    if (this.ictFar?.key !== M.key) {
      // (his own identity built in its turn; the default man's meanwhile)
      const old = this.ictFar;
      if (!D || ictFarRests().has(M.key) || FAR_BUILD.take()) this.ictFar = ictFarRest(F, D, M.spec);
      else if (!old) this.ictFar = ictFarRest(F, null, M.spec);
      if (this.ictFar !== old) ictFarRelease(old);
    }
    const fresh = !this.ictMesh;
    this.ictMeshOn(this.ictFar.geometry, true);
    if (fresh) this.applyFace(false);
    this.farFaceStep();
    if (!this.ictOn) this.showIct(true);
    return true;
  }
  /**
   * (farStep's) his far-face bake on his far head (FEAT-337, WP-FARFACE: operator/farFace.js): his own face's picture (shared by
   * every figure of the same face and brows), asked for once his own identity's far head is in, drawn in its turn (the queue
   * pumped once a frame for rules runtime.msPerFrame ms); until it is done, and on the default man's far head, none (weight 0).
   * Kept while he is nearer (he comes back to it), let go when his face changes or he goes.
   */
  farFaceStep() {
    const R = this.ictFar, U = this.ictFarMat?.userData?.U;
    if (!U) return;
    if (R?.faceKey && R.faceSrc) {
      const brows = /^#[0-9a-f]{6}$/i.test(this.looks?.hairColour ?? '') ? this.looks.hairColour.toLowerCase() : null;
      const key = farFaceKey(R.faceKey, brows);
      if (this.farFace?.key !== key) {
        const old = this.farFace;
        this.farFace = farFaceFor(key, R.faceSrc, { brows });
        farFaceRelease(old);
      }
    }
    pumpFarFaces();
    const E = R?.faceKey && this.farFace?.ready ? this.farFace : null;
    U.uFarT.value = E ? E.tex : FAR_FACE_TEX;
    U.uFarW.value[0] = E ? FAR_FACE.runtime.weight : 0;
  }
  /** The ICT head shown or not (WP-NOSCULPTHEAD: the old sculpted head's mesh is never drawn: his hair's scaffold only). */
  showIct(on) {
    this.ictOn = on;
    if (this.ictMesh) this.ictMesh.visible = on;
    const fm = this.lod.find(([, k, i]) => k === 'person' && i === 2)?.[0];
    if (fm) fm.visible = false;
  }
  setLooks(L) {
    // (what they leave out filled by his seed's person, FEAT-291: sim/personLooks.js; on by default since WP-PERSON2, looks.person
    // false off, a number that person; his freckles on his face)
    L = personLooks(L);
    // (WP-CROWDHAIR: the crowd's face and body hair cut to his class at the tier: sim/crowdHair.js, render/quality.js crowdHair)
    L = crowdHairLooks(L, LIVE.crowdHair);
    if (L && Number.isFinite(L.freckles)) this.face?.setLife({ freckles: L.freckles });
    // (FEAT-476: his looks' marks of close combat, by their ages: sim/faceMarks.js; an agent's own over them by setLife)
    if (L?.faceMarks || this.faceMarksLooks) this.setFaceMarks(faceMarksOf((this.faceMarksLooks = { looks: L }), 0));
    for (const o of this.looksParts ?? []) o.parent?.remove(o);
    this.looksParts = [];
    const U = this.mat?.userData ?? {};
    const hex = (h, d) => {
      const m = /^#?([0-9a-f]{6})$/i.exec(String(h ?? ''));
      if (!m) return d;
      const v = parseInt(m[1], 16);
      return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
    };
    if (U.uCloth) U.uCloth.value = L?.teamAmount > 0 ? [...hex(L.team, [0.36, 0.39, 0.28]), L.teamAmount] : (this.outfitCloth ?? [0.5, 0.5, 0.5, 0]).slice();
    this.looks = L ?? null;
    // (FEAT-468, WP-PEOPLEREAL: his looks' age reshapes his body too, as human.html's slider does: sim/ageLook.js bodyAtAge over
    // the body he was given; cached, so only a new age step bakes again; ageHold: a slider moving, his body by it when let go)
    const G = this.bodyGiven !== undefined ? this.bodyGiven : this.body ?? null;
    if (this.skel && !this.ageHold && bodyAtAge(G, this.looks) !== (this.body ?? null)) this.bodyAt(G);
    this.applySight();
    if (U.uTattoo) U.uTattoo.value = L?.tattoos ? 1 : 0;
    // his tattoos placed and scaled from a design or a picture (the Agent tab's marks: operator/kitGear.js tattooArt)
    tattooArt(this, L?.marks ?? null);
    // his face's own (garment.js faceOf: brows, lips, stubble, eyes' colour, the jaw and nose), from his seed
    const Fc = faceOf(L?.seed ?? L?.name ?? (this.faceSeed ??= ++FACE_SEED), L ?? {});
    // (WP-SKINTONE, FEAT-494: his skin's tone as pigments, render/skinPigment.js: melanin, blood, carotene (skin.json pigment.tones), his
    // seed's flush his ruddiness; the vertex stage works his colour out of them (uHb, operator/skinA6.js A6_VERT), his pre-integrated
    // table by his melanin's step (uPreInt); uSkin his rest colour as sRGB for the stand-in and what else reads it)
    // (FEAT-495, WP-SCRIPTRUN2: a person from a picture her own pigments, fitted to its lit skin: looks.skinPigment { mel, hb, car })
    const SP = L?.skinPigment && Number.isFinite(L.skinPigment.mel) && Number.isFinite(L.skinPigment.hb) ? L.skinPigment : null;
    const tone = SP ?? (L && TONES[L.skin] ? L.skin : 'medium');
    this.melanin = SP ? SP.mel : toneOf(tone).mel;
    if (U.uHb) pigmentUniform(tone, Fc.face2[2], U.uHb.value);
    if (U.uPreInt) U.uPreInt.value = preIntTexture(this.melanin);
    if (U.uSkin) U.uSkin.value = SP || (L && TONES[L.skin]) ? [...restAlbedo(U.uHb?.value ?? pigmentUniform(tone, Fc.face2[2])).map((v) => Math.pow(Math.min(1, v), 1 / 2.2)), 1] : [0, 0, 0, 0];
    if (U.garment) (U.garment.uFace.value = Fc.face), (U.garment.uFace2.value = Fc.face2), (U.garment.uHair.value = Fc.hair), (U.garment.uBuild.value = Fc.build);
    // his face as sculpted (sim/faceSculpt.js: the Rig's 😀 Face tab), the woman's head under a woman's body
    this.applyFace(false);
    // (FEAT-455, WP-AGESKIN: his looks' age on his skin too: the body's, the neck's, the face's and the hands' uSkL.z, the veins
    // showing; operator/sculptLayers.js skinAgeOn. Before it only the Body tab's own skin age reached his body's skin)
    skinAgeOn(this);
    if (!L) {
      this.hair?.dispose();
      this.hair = null;
      this.cloth?.dispose();
      this.cloth = null;
      this.outfitClothOn = undefined;
      this.wearOutfitCloth();
      return this;
    }
    // his clothes by patterns (sim/clothPattern.js, operator/clothFigure.js): over his bare body near the camera; none of
    // his own: his outfit's (wearOutfitCloth)
    this.outfitClothOn = L.cloth ? undefined : this.outfitDressed?.cloth ?? null;
    attachCloth(this, L.cloth ? L : { cloth: this.outfitClothOn }, loadAnatAssets);
    // (FEAT-495, WP-SCRIPTRUN2: her walk in a narrow long skirt (short steps) and the heel she stands on, from what she wears)
    this.gait = clothGait(L.cloth ?? null);
    this.heel = clothHeel(L.cloth ?? null);
    const add = (bone, mesh) => {
      mesh.castShadow = true;
      this.bones[bone]?.add(mesh);
      this.looksParts.push(mesh);
      return mesh;
    };
    const hairM = new THREE.MeshStandardMaterial({ color: new THREE.Color(...hex(L.hairColour, [0.23, 0.16, 0.11])).convertSRGBToLinear(), roughness: 0.6, map: strandTexture(), bumpMap: strandTexture(), bumpScale: 1.5 });
    // his hair, beard and brows groomed (sim/groom.js, drawn by operator/hairGroom.js: shells, cards by tier);
    // a stand-in whose face has no regions keeps the meshes below
    const groomed = attachHair(this, L);
    if (!groomed && L.hair && L.hair !== 'none') {
      // (his crown: the sculpt's own short hair (shader.js id 19, in his hair's colour: garment.js faceOf), not a
      // cap over it; what grows longer hangs off the head bone, its strands drawn: a ponytail, long hair, a beard)
      if (L.hair === 'long') {
        const back = add('head', new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.085, 0.24, 14, 1, true, Math.PI * 0.5, Math.PI), hairM));
        back.position.set(0, 0.0, -0.02);
        back.material.side = THREE.DoubleSide;
      }
      if (L.hair === 'ponytail') {
        const tail = add('head', new THREE.Mesh(new THREE.CapsuleGeometry(0.025, 0.16, 4, 8), hairM));
        tail.position.set(0, 0.02, -0.12);
        tail.rotation.x = 0.35;
      }
    }
    // (a beard: his groom's on the ICT head's own skin, operator/hairGroom.js; the old sculpted jaw's shell went with that head,
    // WP-NOSCULPTHEAD; far off the painted one, garment.js uBuild.w)
    return this;
  }

  /**
   * A shot off the string he holds, now (the sim's ai/soldier.js m.loosedAt, by render/enemies.js): a crossbow's string
   * snaps forward, its bolt gone, and it is spanned and loaded again by its rig file's times (operator/crossbowRig.js).
   */
  loose() {
    this.loosedAt = this.clock;
    return this;
  }

  /**
   * A sword in his hands (ai/loadout.js PRIMARY .sword: 'longsword' a knight's, 'katana' a
   * samurai's; null: none): held as the knife is (the grip in the right fist, the blade out of the
   * top of it), a two-handed grip's length of hilt below.
   */
  setSword(kind = null, o = {}) {
    // (the hand it is in, a spear's banner: the Agent tab's, PLAN3 EV)
    const hand = o.hand === 'left' ? 'L' : 'R';
    const key = `${kind}|${hand}|${o.banner ?? ''}`;
    if (this.sword?.userData.key === key || (!kind && !this.sword)) return this;
    if (this.sword) {
      this.sword.parent?.remove(this.sword);
      this.sword = null;
    }
    // (the bow's quiver goes with it: operator/bowRig.js wearQuiver)
    if (this.quiver && kind !== 'bow') {
      this.quiver.parent?.remove(this.quiver);
      this.quiver = null;
    }
    if (!kind) return this;
    // the Agent tab's hand weapons (operator/kitGear.js weaponModel: a dagger, a sabre, axes, a halberd, a mace...; a pike in
    // the fist of one who is not a phalangite, whose sarissa is his outfit's)
    const made = kind === 'pike' && this.outfit === 'phalangite' ? null : weaponModel(kind, { banner: o.banner });
    if (made) {
      made.userData.key = key;
      const T = gripFrame(this, hand);
      made.position.copy(T.p);
      made.quaternion.copy(T.q);
      this.bones['hand' + hand].add(made);
      this.sword = made;
      return this;
    }
    const g = new THREE.Group();
    g.userData.kind = kind;
    g.userData.key = key;
    const steel = mat('steel', { color: '#c9ccd0', rough: 0.22 });
    const dark = mat('leather', { color: kind === 'katana' ? '#1a1418' : '#3a2a1c', rough: 0.75 });
    const gold = mat('brass', { color: '#8a6a2a', rough: 0.4 });
    const add = (geo, mat, y = 0, rz = 0, x = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, 0);
      m.rotation.z = rz;
      m.castShadow = true;
      g.add(m);
      return m;
    };
    if (kind === 'bow') {
      // a bow in the left fist: its limbs up and down along the grip's axis, curving back to their
      // tips (towards him), the string between them; the grip as the knife's mirrored to the left hand
      // (FEAT-216: operator/bowRig.js: on his back until taken, the string on the draw hand, the limbs bending, the arrow)
      const mx = (v) => new THREE.Vector3(-v.x, v.y, v.z);
      const E = mx(K_E0), Bv = mx(K_B0);
      // (the grip in the left fist: the right fist's, mirrored, as gripFrame holds a left-hand weapon)
      const grip = { p: mx(K_G0), q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(E, Bv, E.clone().cross(Bv))) };
      const bow = makeBow({ wood: mat('wood', { color: '#7a5230', rough: 0.65 }), leather: dark, steel, grip, back: BOW_BACK, handR: K_G0 });
      bow.userData.key = key;
      // (on his back: bowStep takes it into the hand)
      bow.userData.bow.at = 'back';
      bow.position.copy(BOW_BACK.p);
      bow.quaternion.copy(BOW_BACK.q);
      this.bones.chest.add(bow);
      this.sword = bow;
      // (its arrows in a quiver at his right hip, where the string hand takes them: the library's kit/tools/quiver, WP-ARMS2)
      wearQuiver(this, REST.hips);
      return this;
    }
    if (kind === 'spear') {
      // an ash shaft as long as he is tall and a bit, held a third of the way up; a leaf-shaped iron head
      const ash = mat('wood', { color: '#8a6a44', rough: 0.8 });
      add(new THREE.CylinderGeometry(0.014, 0.016, 2.1, 8), ash, 0.35);
      add(new THREE.ConeGeometry(0.03, 0.26, 4), steel, 1.53).rotation.y = Math.PI / 4;
      add(new THREE.CylinderGeometry(0.018, 0.016, 0.08, 8), steel, 1.38);
    } else if (kind === 'pike') {
      // (the sarissa is the pikeman's outfit's: setDrillStance holds it where his stance does; nothing in the fist)
      this.sword = null;
      return this;
    } else if (kind === 'gladius') {
      // the gladius: a ribbed bone grip, a round pommel, a short broad blade with a long point
      add(new THREE.CylinderGeometry(0.015, 0.017, 0.1, 8), mat('wood', { color: '#d8ccb0', rough: 0.6 }), -0.02);
      add(new THREE.SphereGeometry(0.028, 10, 8), mat('wood', { color: '#6a4a2a', rough: 0.5 }), -0.09);
      add(new THREE.BoxGeometry(0.07, 0.02, 0.03), gold, 0.04);
      add(new THREE.BoxGeometry(0.05, 0.46, 0.006), steel, 0.28);
      add(new THREE.ConeGeometry(0.025, 0.1, 4), steel, 0.56).rotation.y = Math.PI / 4;
    } else if (kind === 'machete') {
      // a wooden grip with its rivets, a broad, straight blade widening a little to its tip
      add(new THREE.CylinderGeometry(0.015, 0.017, 0.13, 8), dark, -0.02);
      add(new THREE.BoxGeometry(0.005, 0.44, 0.045), mat('steel', { color: '#8d9296', rough: 0.45, dirt: 0.2 }), 0.27);
      add(new THREE.BoxGeometry(0.005, 0.1, 0.055), steel, 0.45, 0, 0.002);
    } else if (kind === 'katana') {
      // the tsuka (wrapped hilt, long enough for both hands), the round tsuba, the curved blade
      add(new THREE.CylinderGeometry(0.014, 0.015, 0.26, 10), dark, -0.06);
      add(new THREE.CylinderGeometry(0.038, 0.038, 0.006, 16), gold, 0.074);
      const segs = 4;
      for (let i = 0; i < segs; i++) {
        const len = 0.18;
        const curve = 0.045 * i;
        add(new THREE.BoxGeometry(0.0055, len, 0.026 - i * 0.003), steel, 0.08 + len * (i + 0.5), -curve, -0.004 * i * i);
      }
    } else {
      // the longsword: a long grip and pommel, a straight crossguard, a straight double-edged blade
      add(new THREE.CylinderGeometry(0.014, 0.016, 0.22, 10), dark, -0.05);
      add(new THREE.SphereGeometry(0.022, 10, 8), steel, -0.17);
      add(new THREE.BoxGeometry(0.2, 0.016, 0.022), steel, 0.065);
      add(new THREE.BoxGeometry(0.044, 0.82, 0.006), steel, 0.48);
      add(new THREE.ConeGeometry(0.022, 0.06, 4), steel, 0.92).rotation.y = Math.PI / 4;
    }
    // (in the hand chosen: the left the right's mirror, operator/kitGear.js gripFrame)
    const T = gripFrame(this, hand);
    g.position.copy(T.p);
    g.quaternion.copy(T.q);
    this.bones['hand' + hand].add(g);
    this.sword = g;
    return this;
  }
  /**
   * The weapon the close-combat code has him hold (render/closeCombat.js showHeld; sim/closeCombat.js):
   * 'knife' (his own, out of its sheath into his right fist), 'pistol' (from its library model, in
   * his right fist) or null; and whether a pistol sits in the holster on his right thigh (setSidearm).
   * The clips follow (clipName: CC_AS): the knife's stance and stab, the pistol held at gunpoint.
   */
  setCloseCombatWeapon(held = null, holster = false) {
    this.ccHeld = held === 'knife' || held === 'pistol' ? held : null;
    this.ccHolster = !!holster;
    // (the knife: the rig's own, in his fist or hidden in its sheath)
    const k = this.parts?.knife;
    if (k && !k.userData.pivot) {
      if (this.ccHeld === 'knife') {
        this.holdKnife(true);
        k.visible = true;
      } else if (k.parent === this.bones.handR) {
        this.holdKnife(false);
        k.visible = false;
      }
    }
    // (a pistol in his fist)
    this.holdPistol(this.ccHeld === 'pistol');
    // (the one in his holster: his sidearm)
    if (this.ccHolster) this.setSidearm('pistol');
    const sp = this.parts?.sidePistol;
    if (sp && sp.parent === this.bones.hips) sp.visible = this.ccHolster;
    return this;
  }
  /** The close-combat pistol in his right fist (its library model, render/closeCombat.js pistolModel), or out of it. */
  holdPistol(inHand) {
    let g = this.ccPistol;
    if (!inHand && !g) return;
    if (!g) {
      g = this.ccPistol = pistolModel();
      g.visible = false;
    }
    if (inHand) {
      if (g.parent !== this.bones.handR) {
        this.bones.handR.add(g);
        const T = this.A.knifeHand;
        g.position.copy(T.p);
        g.quaternion.copy(T.q);
      }
      g.visible = true;
    } else g.visible = false;
  }
  /**
   * Whether the soldier's webbing is drawn on him (FEAT-274 WP-REBASE; it was the beltOff workaround): the thigh holster,
   * the knife in its sheath on his thigh, the flash-bang and the torch on his belt are the soldier's kit, drawn on a kit
   * that starts from the soldier's and is worn as a soldier. A kit from the blank person (the knight's, king's, samurai's,
   * the pirate's) has none of it: his own belt, knife and holster are his kit's (operator/kitGear.js wearKitGear's own
   * knife, setLoadout's own holster). Under another outfit his kit is worn as the blank person's (setLoadout, asPerson:
   * WP-REBASE stage 2), so none of it there either.
   */
  get webbing() {
    return this.kitBase !== 'person' && !this.ownOutfit;
  }
  /**
   * Whether he is dressed in an outfit of his own (a knight's, a robe, a seaman's, a civilian's: setOutfit), not the
   * soldier's (FEAT-274 WP-REBASE stage 2). Its own pieces stand for his kit's helmet, armour and pack there (his loadout's
   * numbers for the AI: what stops a hit, what he carries), and his IFAK and water are carried in it (no soldier's pouch
   * on a robe): setLoadout.
   */
  get ownOutfit() {
    return this.outfit != null && this.outfit !== 'soldier';
  }
  /**
   * The knife in the right hand, or in its sheath: back in it, drawn as his kit has it and only on a soldier (webbing).
   * (FEAT-274 WP-BLANKBODY: this was put right every frame after WP-KITFIX2 hid the soldier's sheathed knife at the
   * pirate's hip; it changes only here, when the knife goes back in, setLoadout and setOutfit.) A knife of his own in its
   * scabbard at his belt (a kit from the blank person, WP-REBASE): its blade not there while it is in his hand.
   */
  holdKnife(inHand) {
    const own = this.kitGear?.ownKnife?.blade;
    if (own) own.visible = !inHand;
    const k = this.parts.knife;
    const par = inHand ? this.bones.handR : this.bones.thighR;
    if (k.userData.pivot || k.parent === par) return;
    par.add(k);
    const T = inHand ? this.A.knifeHand : this.A.knifeSheath;
    k.position.copy(T.p);
    k.quaternion.copy(T.q);
    if (!inHand) k.visible = this.kitFlags?.knife !== false && this.webbing;
    // (his own knife out of its scabbard: the figure's knife in his hand, shown; the soldier's as it was)
    else if (own) k.visible = true;
  }
  /** With armour (the plate carrier, its plates and pouches) or in his shirt. */
  setArmour(on) {
    this.armour = !!on;
    this.parts.carrier.visible = this.armour;
    // (what he wears under it held under it: operator/clothFigure.js)
    if (this.cloth?.cloth) this.cloth.set(this.cloth.cloth, this.body);
    return this;
  }
  /**
   * The weapon's recoil (ai/recoil.js recoilSpec: kick, muzzle rise, recovery, fire mode) and the
   * shooter's control: the firing clips rebaked for it (one trigger pull each loop).
   */
  setRecoil(R, control = 1) {
    this.recoil = R;
    this.recoilControl = control;
    this.rebake();
    return this;
  }
  /**
   * The handling kind of the weapon in his hands (ai/weapons.js HANDLING): his primary ('rifle',
   * 'shotgun', 'pistol', 'mg'), 'carbine' (the secondary), 'torch' (the flame gun), 'knife', 'none'.
   */
  get handling() {
    if (this.weapon === 'torch') return 'torch';
    if (this.weapon === 'secondary') return this.sidearm === 'pistol' ? 'pistol' : 'carbine';
    if (this.weapon === 'knife' || this.weapon === 'none') return this.weapon;
    if (this.weapon === 'fists') return 'unarmed';
    return this.primaryKind;
  }
  /** May he do act (a clip name: a roll, crawl, a parkour move...) with the weapon in his hands? (ai/weapons.js) */
  allows(act) {
    // (the flame gun's tanks on his back rule out what they rule out, whatever is in his hands;
    // and what he has not learnt, if he has a skill tree: this.skills, ai/skills.js)
    return handlingAllows(this.parts.tanks?.parent === this.bones.chest ? 'torch' : this.handling, act) && handlingAllows(this.handling, act) && knows(this, act);
  }
  /**
   * His primary weapon: 'rifle', 'shotgun', 'pistol' or 'mg' (not for a flame trooper): the
   * weapon on the weapon bone (its own mesh: the rifle's hidden under it), the clips held its way.
   */
  setPrimary(kind = 'rifle') {
    if (this.loadout === 'torch' || !PRIMARY_MESH[kind] || kind === this.primaryKind) return this;
    this.primaryKind = kind;
    const rifle = this.parts.rifle;
    for (const g of Object.values(this.guns)) g.removeFromParent();
    const own = PRIMARY_MESH[kind] === 'own' || PRIMARY_MESH[kind] === 'ownMag';
    rifle.material = own ? HIDDEN : this.kitMat;
    this.parts.mag.visible = PRIMARY_MESH[kind] !== 'own';
    const g = this.gunMesh(kind);
    if (g) rifle.add(g);
    this.restyle();
    return this;
  }
  /** The mesh of a primary (cloned once from the assets), or null for the rifle. */
  gunMesh(kind) {
    const src = this.A.guns?.[kind];
    if (!src) return null;
    if (!this.guns[kind]) {
      this.guns[kind] = src.clone();
      if (kind === 'shotgun') this.pump = this.guns[kind].getObjectByName('pump');
    }
    return this.guns[kind];
  }
  /** The clips held the way the weapon in his hands is (WEAPON_STYLE), when that changes. */
  restyle() {
    const k = this.handling;
    if (k === 'knife' || k === 'none' || k === 'unarmed') return; // (the knife, empty-handed and hand-to-hand clips are their own)
    const kind = WEAPON_STYLE[k] !== undefined ? k : 'rifle';
    if (kind === this.styleKind && this.bakedKey) return;
    this.styleKind = kind;
    this.rebake();
  }
  /**
   * The weapon's own clips (weaponClips) and its firing clips (its recoil: setRecoil, else the
   * weapon's own), baked once for each setting and shared by every figure with it.
   */
  rebake() {
    const kind = this.styleKind ?? 'rifle';
    const S = WEAPON_STYLE[kind];
    const R = this.recoil ?? (S && GUN_OF[kind] ? recoilSpec(GUN_OF[kind]) : null);
    const control = this.recoil ? this.recoilControl ?? 1 : 1;
    const rk = R ? `${R.kind}|${R.scale}|${R.mode}|${R.rounds}|${control}` : '-';
    const key = `${kind}|${rk}`;
    if (this.bakedKey === key) return;
    const was = this.bakedKey?.split('|')[0] ?? 'rifle';
    this.bakedKey = key;
    const clips = {};
    if (was !== kind) {
      const own = weaponClips(kind);
      // (the kind's own clips read, so baked, only when played: swapClips takes a function for them)
      for (const n of STYLED) clips[n] = n in own ? () => own[n] : this.A.clips[n];
    }
    if (R && kind !== 'torch') {
      let sc = SHOOT_CACHE.get(key);
      if (!sc) SHOOT_CACHE.set(key, (sc = weaponShootClips(R, control, kind)));
      Object.assign(clips, sc);
    } else for (const n of Object.keys(SHOOT)) clips[n] = this.A.clips[n];
    this.swapClips(clips);
  }
  /**
   * Put these clips in place of the ones of the same names (the one playing goes on where it was). A
   * clip given as a function is made when its action is first read (this.actions[name]), unless it is
   * the one playing now: a weapon kind's clips baked as they are played (weaponClips).
   */
  swapClips(clips) {
    const A = this.actions;
    const keep = (name, v) => Object.defineProperty(A, name, { value: v, enumerable: true, configurable: true, writable: true });
    for (const name in clips) {
      // (an action not made yet, its clip still to bake: none to stop)
      const old = Object.getOwnPropertyDescriptor(A, name)?.get ? null : A[name];
      let clip = clips[name];
      if (typeof clip === 'function') {
        if (!old || this.current !== old) {
          if (old) {
            old.stop();
            if (!BASE_CLIPS.has(old.getClip())) this.mixer.uncacheAction(old.getClip());
          }
          const make = clip;
          Object.defineProperty(A, name, {
            enumerable: true,
            configurable: true,
            get: () => {
              const c = make();
              const a = c ? this.actionOf(name, c) : undefined;
              keep(name, a);
              return a;
            },
            set: (v) => keep(name, v),
          });
          continue;
        }
        clip = clip();
      }
      if (!clip || old?.getClip() === clip) continue;
      const a = this.actionOf(name, clip);
      keep(name, a);
      if (!old) continue;
      if (this.current === old) {
        const t = old.time, k = old.getEffectiveTimeScale();
        old.stop();
        a.reset();
        a.setEffectiveTimeScale(k);
        a.setEffectiveWeight(1);
        a.time = Math.min(t, clip.duration);
        a.play();
        this.current = a;
      } else old.stop();
      if (!BASE_CLIPS.has(old.getClip())) this.mixer.uncacheAction(old.getClip());
    }
  }
  /** The mixer's action for a clip under name (once: played once and held at its end). */
  actionOf(name, clip) {
    const a = this.mixer.clipAction(clip);
    if (ONCE[name]) {
      a.setLoop(THREE.LoopOnce);
      a.clampWhenFinished = true;
    }
    return a;
  }
  /** The shotgun's pump: where the left hand has it along the barrel (it slides back in the pump stroke). */
  updatePump() {
    const B = this.bones, pump = this.pump;
    if (!pump || pump.parent?.parent !== this.parts.rifle) return;
    for (const b of [B.upperArmL, B.foreArmL, B.handL, B.weapon]) b.updateMatrix();
    const m = _pm.copy(B.upperArmL.matrix).multiply(B.foreArmL.matrix).multiply(B.handL.matrix);
    const palm = _pv.copy(ROPE_L).applyMatrix4(m).applyMatrix4(_pm.copy(B.weapon.matrix).invert());
    const ax = this.A.pumpAxis;
    const x0 = PUMP_REST + WEAPON_STYLE.shotgun.lGo[0];
    const along = palm.dot(ax);
    // (only while the hand is on it: near the barrel's axis below it)
    const off = palm.clone().addScaledVector(ax, -along).sub(PUMP_PERP).length();
    const dx = off < 0.08 ? Math.max(-PUMP_STROKE * 1.1, Math.min(0, along - x0)) : 0;
    pump.position.copy(ax).multiplyScalar(dx);
  }
  /** How fast a clip plays from now on (e.g. a veteran's reload, 0.7..1.5). */
  setClipSpeed(name, k) {
    this.clipSpeed[name] = k;
    if (this.shown === name) {
      this.rate0 = k;
      this.current?.setEffectiveTimeScale(k * this.adjK());
    }
    return this;
  }
  /**
   * The animation editor's adjustments for this figure (operator/animAdjust.js: { clipName:
   * adjustment }, as an agent keeps them: ai/agents.js anim): each clip played adjusted, its timing,
   * its bones' offsets and amplitude, its root, its IK ends, its feet locked. null: the clips as they
   * are (nothing done a frame). Called again after the set was changed (the editor): compiled anew.
   */
  setAnimAdjust(set) {
    const on = !!(set && typeof set === 'object' && Object.keys(set).length);
    this.adjSet = on ? set : null;
    this.adjC = on ? new Map() : null;
    if (on || this.adjWatch) this.adjLayer ??= new AdjustLayer(this);
    if (!on) this.adjLayer?.restore();
    // (what plays now at its new rate, its loop as it is set)
    const a = this.current;
    if (a) {
      const C = this.adjOf(this.shown);
      if ((C && C.loop !== 'clip') || a.adjLoop) {
        const once = C ? !C.loops : !!ONCE[this.shown];
        a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
        a.clampWhenFinished = once;
        a.adjLoop = !!C && C.loop !== 'clip';
      }
      if (a.getEffectiveTimeScale() !== 0) a.setEffectiveTimeScale(this.rate0 * this.adjK());
    }
    return this;
  }
  /** The editor watching (on): its readings kept each frame (the ends, the targets, the feet's slide), adjusted or not. */
  watchAdjust(on) {
    this.adjWatch = !!on;
    if (on) this.adjLayer ??= new AdjustLayer(this);
    if (this.adjLayer) this.adjLayer.watch = !!on;
    return this;
  }
  /** The compiled adjustment of clip name (null: none). */
  adjOf(name) {
    // (a custom clip: its own keys, compiled once for all figures; a built-in one edited in the Rig: its saved copy's)
    const cus = CUSTOM[name] ?? OVERRIDE[name];
    if (cus) {
      let C = CUSTOM_C.get(cus);
      if (!C) CUSTOM_C.set(cus, (C = compileCustom(cus)));
      return C;
    }
    if (!this.adjSet || !name) return null;
    let C = this.adjC.get(name);
    if (C === undefined) this.adjC.set(name, (C = compileAdjust(this.adjSet[name], !ONCE[name])));
    return C;
  }
  /** How much faster the clip playing runs for its adjustment (its length and speed). */
  adjK(a = this.current, name = this.shown) {
    const C = (this.adjSet || CUSTOM[name] || OVERRIDE[name]) && a ? this.adjOf(name) : null;
    return C ? compiledK(C, a.getClip().duration) : 1;
  }
  /**
   * A custom clip's events as it passes them (ai/customAnims.js): each one to onClipEvent(ev,
   * figure) (a sound, a footstep, a hit, a release); a release to onRelease(the right hand's world
   * point, figure) as a grenade's is; while a hit's window is open, hitWindow is it (else null).
   */
  clipEvents() {
    const a = this.current;
    const E = a && this.adjOf(this.shown)?.events;
    const u = a ? a.time / a.getClip().duration : 0;
    const u0 = this.evU ?? -1;
    this.evU = u;
    this.hitWindow = null;
    // its soundtrack (audio/cues.js: the Rig's Soundtrack panel): the cues it passed, where he is
    const cl = a && (CUSTOM[this.shown] ?? OVERRIDE[this.shown]);
    if (cl?.cues?.length && u !== u0) {
      const L = cl.length, p = this.group.getWorldPosition(CUE_AT);
      fireCues(cl, u0 < 0 ? -1 : u0 * L, u * L, { length: L, loops: !!cl.loop, at: [p.x, p.y, p.z], by: this, rate: a.getEffectiveTimeScale() || 1 });
    }
    // (WP-EMOKEYS) its emotion keys (clip.emotions: sim/emotionKeys.js): his face's keyed emotion at this time of it, eased by
    // its keys; only where his face shows its expression (level 2: nothing further out)
    this.clipFeelKeys(cl, u);
    if (!E?.length) return;
    for (const ev of E) {
      if (ev.type === 'hit' && u >= ev.u && u <= ev.to) this.hitWindow = ev;
      if (u === u0) continue;
      const crossed = u0 < u ? ev.u > u0 && ev.u <= u : ev.u > u0 || ev.u <= u;
      if (!crossed) continue;
      this.onClipEvent?.(ev, this);
      if (ev.type === 'release') this.onRelease?.(this.bones.handR.getWorldPosition(new THREE.Vector3()), this);
    }
  }
  /** (WP-EMOKEYS) A clip's emotion keys at phase u on his face (FaceAnim.setFeel), or none (cl null: the keyed emotion let go). */
  clipFeelKeys(cl, u) {
    const K = cl?.emotions;
    if (!K?.length || this.faceLevel < 2 || !this.face) {
      if (this.clipFeel) (this.face?.setFeel(null), (this.clipFeel = false));
      return;
    }
    this.face.setFeel(emotionTrackAt(K, u * cl.length, cl.length, (this.clipFeelS ??= {})));
    this.clipFeel = true;
  }
  /** An eased clip: its rate where it is now (slow at its ends, quicker between; the same period). */
  easeAdjusted() {
    const a = this.current;
    const C = a && this.adjOf(this.shown);
    if (!C?.easeTab || a.getEffectiveTimeScale() === 0) return;
    const d = a.getClip().duration;
    a.setEffectiveTimeScale(this.rate0 * compiledK(C, d) * easeRateAt(C, a.time / d));
  }
  /** The adjustments laid over the mixer's pose: the clip playing's, and the one it fades from while it does. */
  applyAdjust(dt) {
    const E = this.adjE;
    let n = 0;
    const a = this.current;
    if (a) {
      E[0][0] = this.adjOf(this.shown);
      E[0][1] = a;
      E[0][2] = a.getEffectiveWeight();
      n = 1;
    }
    const P = this.adjPrev;
    if (P && P[0] !== a && P[0].getEffectiveWeight() > 0) {
      E[n][0] = this.adjOf(P[1]);
      E[n][1] = P[0];
      E[n][2] = P[0].getEffectiveWeight();
      n++;
    } else this.adjPrev = null;
    this.adjLayer.apply(dt, E, n);
  }
  /** Look up (+) or down (-), radians (about +-1.1): the head, neck and upper body bend, the arms and rifle with them, over any clip. */
  setLook(pitch) {
    this.look = Math.max(-1.2, Math.min(1.2, pitch || 0));
    return this;
  }
  /**
   * Play a clip by name (o.fade: cross-fade s; o.restart; o.speed: its speed, else the one set by
   * setClipSpeed). Weapon clips (drawRifle, drawKnife, holsterRifle...) move the weapons too.
   */
  play(name, o = {}) {
    if (this.shown === 'die' && name !== 'die' && !o.force) return this;
    // (spanning his crossbow, operator/crossbowRig.js: its clip held through it; what is asked for meanwhile comes after)
    if (this.spanning && name !== this.spanning && name !== 'die' && !o.force) {
      if (!ONCE[name]) this.resume = name;
      return this;
    }
    this.switching = null;
    // a custom clip (ai/customAnims.js): its base clip played under its keys; one that is gone: idle, said once
    if (isCustomId(name) && !CUSTOM[name]) {
      if (!MISSING.has(name)) console.warn(`operator: no clip ${name} (a custom animation not in this library): idle instead`);
      MISSING.add(name);
      name = 'idle';
    }
    // (a built-in clip edited in the Rig and saved: its copy, keyed over it, plays wherever it does)
    const cus = CUSTOM[name] ?? OVERRIDE[name];
    name = this.arrange(name);
    if (!name) return this;
    this.restyle();
    const key = this.clipName(cus ? cus.base : name);
    const a = this.actions[key];
    if (!a) return this;
    if (this.current === a && this.shown === name && !ONCE[name] && !o.restart) return this;
    if (cus) {
      this.adjLayer ??= new AdjustLayer(this);
      this.adjCustom = true;
    }
    this.evU = -1;
    // (adjusted: its blend in, or the blend out of the one it starts from; its loop; its length and speed)
    const C = this.adjSet ? this.adjOf(name) : null;
    const Cp = this.adjSet && this.current && this.current !== a ? this.adjOf(this.shown) : null;
    const fade = C?.blendIn ?? Cp?.blendOut ?? o.fade ?? 0.25;
    if (ONCE[name] && !ONCE[this.shown]) this.resume = this.state;
    a.reset();
    if ((C && C.loop !== 'clip') || a.adjLoop) {
      const once = C ? !C.loops : !!ONCE[name];
      a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
      a.clampWhenFinished = once;
      a.adjLoop = !!C && C.loop !== 'clip';
    }
    this.rate0 = o.speed ?? o.timeScale ?? this.clipSpeed[name] ?? 1;
    a.setEffectiveTimeScale(this.rate0 * compiledK(C, a.getClip().duration));
    a.setEffectiveWeight(1);
    a.time = ONCE[name] || o.restart ? 0 : Math.random() * a.getClip().duration;
    a.play();
    if (this.current && this.current !== a) {
      if (fade > 0) this.current.crossFadeTo(a, fade, false);
      else this.current.stop();
      // (the one faded from: its adjustment goes on with its weight while it fades)
      this.adjPrev = fade > 0 ? [this.current, this.shown] : null;
    }
    this.current = a;
    this.shown = name;
    if (!ONCE[name]) this.state = name;
    this.released = false;
    return this;
  }
  setArmed(v) {
    if (this.armed === v) return;
    this.armed = v;
    const n = this.shown;
    this.current = null;
    this.play(ONCE[n] && n !== 'die' ? this.state : n, { fade: 0.2, force: n === 'die' });
  }
  setSpeed(k) {
    this.rate0 = k;
    this.current?.setEffectiveTimeScale(k * this.adjK());
  }
  /**
   * Hold the clip playing at phase u (0..1 of it) instead of running it on its clock: the boat's
   * clips (boatRow in step with the oars, the tiller, the hike: sim/boatCrew.js). null: its clock again.
   */
  setPhase(u) {
    const a = this.current;
    if (!a) return this;
    if (u == null) {
      if (a.getEffectiveTimeScale() === 0) a.setEffectiveTimeScale((this.clipSpeed[this.shown] ?? 1) * this.adjK());
      return this;
    }
    const d = a.getClip().duration;
    a.setEffectiveTimeScale(0);
    a.time = Math.max(0, Math.min(d - 1e-4, u * d));
    return this;
  }
  /**
   * A parkour act over an obstacle of another height than its clip was made for (pkFit: { kind:
   * the move (ai/parkour.js MOVES), geo: the obstacle's, clip: the clip that plays it if not the
   * move's own (a Save-as copy) }; whoever carries him along the move's root path sets it, null
   * when done). The clip's feet are laid out over the move's nominal obstacle: a foot on its top
   * at the nominal height, the other on the floor. The root goes up by the obstacle's own height,
   * so where the two are between (the step up and down of the step and side vaults) a foot would
   * be off by the difference times how far the root has risen. Each foot is put back where it
   * belongs: its height in the obstacle's frame stretched from the nominal top to this one (on
   * the floor, within PK_BAND of it: where it was; within it of the top or above: up or down by
   * the difference; between: in proportion), the leg reaching it (two-bone IK).
   */
  /**
   * On heels (FEAT-495, WP-SCRIPTRUN2): each foot pitched toes down about her side axis at the ankle by sim/clothPattern.js
   * heelPose and her body lifted so her toes stay on the floor (heelLift: turned about the ball), the heel on the shoe's post and the ball
   * (as the post in sim/clothDrape.js shellDrape is cut). Undone with the frame's other bends and the IK hips.
   */
  heelStep(bend) {
    const P = heelPose(this.heel), B = this.bones, g = this.group;
    if (!B?.hips || !B.footL || !B.footR) return;
    g.updateMatrixWorld(true);
    const k = g.getWorldScale(_ikA).x || 1;
    this.ikHips ??= B.hips.position.clone();
    B.hips.position.copy(B.hips.parent.worldToLocal(B.hips.getWorldPosition(_ikB).add(_ikA.set(0, heelLift(this.heel) * k, 0))));
    B.hips.updateMatrixWorld(true);
    const side = _ikA.set(1, 0, 0).transformDirection(g.matrixWorld);
    const qw = new THREE.Quaternion().setFromAxisAngle(side, P.pitch), pq = new THREE.Quaternion();
    for (const s of ['L', 'R']) {
      const f = B['foot' + s];
      f.parent.getWorldQuaternion(pq);
      bend(f, pq.clone().invert().multiply(qw).multiply(pq));
    }
  }
  fitParkour() {
    const F = this.pkFit, a = this.current;
    const kind = F?.kind;
    if (!a || !PK_MOVES[kind] || this.shown !== (F.clip ?? kind)) return;
    const g0 = PK_MOVES[kind].geo, g = { ...g0, ...(F.geo ?? {}) };
    const drop = kind.startsWith('drop');
    const H0 = drop ? -g0.h : g0.h, H = drop ? -g.h : g.h;
    if (!H0 || Math.abs(H - H0) < 1e-4) return;
    const u = Math.max(0, Math.min(1, a.time / a.getClip().duration));
    const up0 = pkRootAt(kind, u, g0)[1], up = pkRootAt(kind, u, g)[1];
    const B = this.bones, grp = this.group;
    grp.updateMatrixWorld(true);
    for (const s of ['L', 'R']) {
      const foot = B['foot' + s];
      const L = grp.worldToLocal(foot.getWorldPosition(_pkA));
      // (the sole's height in the nominal obstacle's frame)
      // (within PK_BAND of the floor or the top: with it; between: stretched)
      const y = (L.y + up0 - PK_ANKLE) * Math.sign(H0), h0 = Math.abs(H0), h = Math.abs(H);
      const b = Math.min(PK_BAND, h0 / 3);
      const y2 = Math.sign(H0) * (y <= b ? y : y >= h0 - b ? y + (h - h0) : b + ((y - b) * (h - 2 * b)) / (h0 - 2 * b));
      const dy = y2 + PK_ANKLE - up - L.y;
      if (Math.abs(dy) < 1e-4) continue;
      L.y += dy;
      // (kept as the clip had them, put back at the next update: the mixer only writes a bone when its clip moves it)
      const th = B['thigh' + s], sh = B['shin' + s];
      (this.pkBent ??= []).push([th, th.quaternion.clone()], [sh, sh.quaternion.clone()]);
      solveLimb(th, sh, foot, grp.localToWorld(L), null);
    }
  }
  /**
   * A wall move under way (wallFit: its m.wallMove, ai/wallMoves.js: kind, geo, from, dir; whoever
   * carries him along it sets it, render/enemies.js): his hands and feet solved onto the wall. Each
   * contact (wallContacts at the clip's phase: the move's, as the clip is played over its time) is a
   * point of the wall's surface or a ledge's edge; the ankle or the wrist is put off it along its
   * normal (RULES.contacts ankle, wrist), weighed in from where the clip has it by the contact's
   * weight, the limb solved to it (two-bone IK: solveLimb), its bones put back next update (pkBent).
   */
  fitWall() {
    const W = this.wallFit, a = this.current;
    if (!a || !W?.geo || !W.from || !WALL_CLIP[this.shown]) return;
    const u = Math.max(0, Math.min(1, a.time / a.getClip().duration));
    const C = wallContacts(W.kind, u, W.geo);
    if (!C.length) return;
    const B = this.bones, CT = WALL_RULES.contacts;
    this.group.updateMatrixWorld(true);
    for (const c of C) {
      const foot = c.end.startsWith('foot'), sd = c.end.slice(-1);
      const up = B[(foot ? 'thigh' : 'upperArm') + sd], lo = B[(foot ? 'shin' : 'foreArm') + sd], end = B[(foot ? 'foot' : 'hand') + sd];
      if (!up || !lo || !end) continue;
      const P = contactPoint(c, W.from, W.dir, foot ? CT.ankle : CT.wrist);
      end.getWorldPosition(_wfE);
      _wfT.set(P[0], P[1], P[2]).sub(_wfE).multiplyScalar(Math.min(1, c.w)).add(_wfE);
      this.keepBone(up);
      this.keepBone(lo);
      solveLimb(up, lo, end, _wfT, null);
    }
  }
  /**
   * World point the upper body turns to while it moves (null: look where you go). Taken as where
   * the target stands: while aiming he pitches the rifle up or down at its chest (1.2 m above it).
   */
  setAim(p) {
    this.aimAt = p ? (Array.isArray(p) ? new THREE.Vector3(p[0], p[1], p[2]) : p.clone()) : null;
  }
  /**
   * Full meshes (true) or the 'low' ones (false, once A.lo is sculpted): the same bones, material
   * and attributes, so it is only a swap of geometry. Returns whether it changed.
   */
  /**
   * His headset's ear cups (face) and his shemagh (body) taken off: his head and body meshes swapped for the bare ones
   * (the seaman's sculpt at his level, loaded once and shared; his far meshes too once sculpted), his muscle bake and
   * beard made for them. Both false: his own again. Async the first time (the bare set is sculpted then).
   */
  setBare(face, body) {
    const want = (face ? 'f' : '') + (body ? 'b' : '');
    if ((this.bareWant ?? '') === want) return;
    this.bareWant = want;
    // (a seaman is bare already; test assets without a sculpt level have no bare set)
    if (this.A.sailor && !this.A0) return;
    const put = (B) => {
      if (this.bareWant !== want || this.gone) return;
      // (not the bare body under his clothes by patterns as his own: its base, WP-FIXPEOPLE)
      const A0 = (this.A0 ??= this.A.clothBase ?? this.A);
      const mix = (P, Q) => [body && Q ? Q[0] : P[0], P[1], face && Q ? Q[2] : P[2], P[3]];
      let A = A0;
      if (want && B) {
        A = Object.create(A0);
        A.person = mix(A0.person, B.person);
        // (his far meshes bare too, once both 'low' sets are sculpted: A0.lo and B.lo come later)
        let memo = null;
        Object.defineProperty(A, 'lo', { get: () => { const L = A0.lo; if (!L) return undefined; const Q = B.lo?.person ?? null; if (memo?.L !== L || memo.Q !== Q) memo = { L, Q, lo: Object.assign(Object.create(L), { person: mix(L.person, Q) }) }; return memo.lo; } });
      }
      const clothed = !!this.A?.clothBase;
      this.A = A;
      // (dressed by patterns, his bare body under them (operator/clothFigure.js bareOn): made again over this one, not
      // replaced by it; WP-FIXPEOPLE: a blank person's kit takes his shemagh off, and when the bare set came in after his
      // garments did, his body was the seaman's sculpt, not the bare body his garments and armour were fitted to)
      if (clothed && this.cloth?.bareOn) {
        this.cloth.bareOn();
        // (his cloth's state settled at once, as a new ClothRig settles it: bareOn takes his meshes again and leaves
        // its mode unset till his next frame, a frame drawn between with his garments neither far nor baked; WP-RUNGSTEADY)
        this.cloth.update?.(0);
        if (this.A.clothBase) return;
      }
      if (this.flesh) fleshDetail(this, this.detail);
      else {
        const src = this.detail || !A.lo ? A : A.lo;
        for (const [m, k, i] of this.lod ?? []) if (k === 'person') m.geometry = src.person[i];
      }
    };
    if (!want) return put(null);
    const lod = this.A0?.lod ?? this.A.lod;
    if (!lod || !BARE.load) return;
    BARE.load(lod).then(put, (e) => console.warn('bare set', e));
  }
  /**
   * The kit he shows asked for (WP-RIGFAST, FEAT-372): assets made body first (loadOperatorBody) hold only the kit
   * asked for, the rest empty geometries till it comes (A.loadKit fills them in place). His armour, helmet and carbine
   * as they show now (a man unarmed, bare-headed, without armour asks for none of them). Before each frame he is drawn;
   * nothing once all is in. → Promise (what he shows, in).
   */
  askKit() {
    const A = this.A;
    if (!A?.loadKit) return Promise.resolve();
    if (Object.keys(KIT_UNITS).every((u) => A.kitIn(u))) return ((this.kitAll = A), Promise.resolve());
    const P = this.parts, want = [];
    if (P.carrier?.visible) want.push('armour');
    if (P.helmet?.visible) want.push('helmet');
    if ((P.rifle?.visible && P.rifle.material !== HIDDEN) || P.mag?.visible || P.secondary?.visible) want.push('carbine');
    const ask = want.filter((u) => !A.kitIn(u));
    return ask.length ? A.loadKit(ask) : Promise.resolve();
  }
  setDetail(hi) {
    const lo = this.A.lo;
    if (!lo || hi === this.detail) return false;
    this.detail = hi;
    const src = hi ? this.A : lo;
    for (const [m, k, i] of this.lod) {
      // (a set without this piece, e.g. a far set with no carrier: keep the one he has, never none)
      const g = i < 0 ? src[k] : src[k]?.[i];
      if (g) m.geometry = g;
    }
    // (his muscle, fat and sculpt: the bake of these meshes for his design, operator/sculptLayers.js)
    if (this.flesh) fleshDetail(this, hi);
    this.cloth?.carrier();
    // (his clothes' state for the rung he is on now, not at his next posing: far off that can be frames away, FEAT-262)
    this.cloth?.update(0);
    return true;
  }
  /**
   * setDetail by the camera's distance (camera: an Object3D; measured in the figure's own metres,
   * whatever its scale in the scene; a little hysteresis, so it does not flicker).
   */
  detailFor(camera, near = LIVE.figDetail ?? NEAR_DETAIL) {
    if (!this.A.lo) return false;
    const e = this.group.matrixWorld.elements, c = camera.matrixWorld.elements;
    const k = Math.hypot(e[0], e[1], e[2]) || 1; // the figure's world scale
    const d = Math.hypot(e[12] + e[4] * 1.2 - c[12], e[13] + e[5] * 1.2 - c[13], e[14] + e[6] * 1.2 - c[14]) / k;
    return this.setDetail(this.detail ? d < near * 1.15 : d < near);
  }
  update(dt) {
    this.clock += dt;
    const g = this.group;
    this.restyle();
    // last frame's twist and look off again first: the mixer only writes a bone when its clip moves it
    for (let i = this.bent.length - 1; i >= 0; i--) this.bent[i][0].quaternion.premultiply(this.bent[i][1]);
    this.bent.length = 0;
    // (the legs fitted to a parkour obstacle last frame back as the clip had them: fitParkour)
    if (this.pkBent) {
      for (const [b, q] of this.pkBent) b.quaternion.copy(q);
      this.pkBent = null;
    }
    // (and the hips put where an IK pose had them: back where the clip leaves them)
    if (this.ikHips) {
      this.bones.hips.position.copy(this.ikHips);
      this.ikHips = null;
    }
    // (and a climber's shoulders drawn out towards his holds: gripOn)
    if (this.ikShoulder) {
      for (const [b, v] of this.ikShoulder) b.position.copy(v);
      this.ikShoulder = null;
    }
    // (and his body's fit: the clip's own hips, weapon and limbs back: setBody)
    if (this.bodyRaw?.on) this.unfitPose();
    // (and his posture: the bends setBody keeps for his body, laid over the clip below)
    if (this.postBent) {
      for (const [b, , qi] of this.postBent) b.quaternion.multiply(qi);
      this.postBent = null;
    }
    // (and his kit's pose over the clip: the shield's grip, a dead arm, a stiff leg: operator/kitGear.js kitPose)
    if (this.kitBent) kitUnpose(this);
    const bend = (b, q) => {
      b.quaternion.premultiply(q);
      this.bent.push([b, q.clone().invert()]);
    };
    // (the adjustment layer's bones back as the mixer left them; an eased clip run at its rate where it is)
    if (this.adjLayer) this.adjLayer.restore();
    if (this.adjSet) this.easeAdjusted();
    this.mixer.update(dt);
    // (motion matching over the mixer's pose, for a figure his owner marks near: operator/motionMatch.js, FEAT-340)
    const motion = this.motionNear ? (this.motion ??= new FigureMotion(this, MOVING)) : this.motion;
    motion?.pose(dt);
    if (this.adjSet || this.adjWatch || this.adjCustom) this.applyAdjust(dt);
    if (this.pkFit) this.fitParkour();
    if (this.wallFit) this.fitWall();
    if ((CUSTOM[this.shown] || OVERRIDE[this.shown]) && !this.sampling) this.clipEvents();
    else if (this.clipFeel) this.clipFeelKeys(null, 0);
    // the clip (the average man's) fitted to his body (setBody): his hips, his hands on the weapon, his feet
    if (this.bodyLo) this.fitPose();
    // (his feet held where they are down: the matched frame's contacts or the clip's own)
    motion?.feet(dt);
    // (and on the ground under them: a slope, a step, a kerb; the hips lowered to the lower foot: operator/groundIK.js, AAA-23)
    groundFit(this, dt);
    // (FEAT-495, WP-SCRIPTRUN2: on heels her feet pitched over them about the balls and she lifted by them: heelStep)
    if (this.heel > 0) this.heelStep(bend);
    // upper-body twist towards the aim point while moving (not when it is behind: no spinning)
    let want = 0;
    if (this.aimAt && MOVING[this.state] && AIMING[this.shown]) {
      const dx = this.aimAt.x - g.position.x, dz = this.aimAt.z - g.position.z;
      let dy = Math.atan2(dx, dz) - g.rotation.y;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      if (Math.abs(dy) < NO_TWIST) want = Math.max(-1.15, Math.min(1.15, dy));
    }
    this.twist += (want - this.twist) * Math.min(1, dt * 5);
    if (Math.abs(this.twist) > 1e-3) {
      const q = new THREE.Quaternion().setFromAxisAngle(UP, this.twist * 0.5);
      bend(this.bones.spine, q);
      bend(this.bones.chest, q);
    }
    // looking up or down (setLook, and the aim point's height while aiming): the spine and chest
    // bend about his side axis; the head, the arms and the rifle on the chest go with them
    let pitch = this.look;
    if (this.aimAt && AIMING[this.shown]) {
      const dx = this.aimAt.x - g.position.x, dz = this.aimAt.z - g.position.z;
      pitch += Math.atan2(this.aimAt.y + AIM_H - g.position.y - (EYE_H[this.shown] ?? 1.45), Math.max(0.5, Math.hypot(dx, dz)));
    }
    if (this.shown === 'die') pitch = 0;
    pitch = Math.max(-1.2, Math.min(1.2, pitch));
    this.pitch += (pitch - this.pitch) * Math.min(1, dt * 6);
    if (Math.abs(this.pitch) > 1e-3) {
      const side = new THREE.Vector3(Math.cos(this.twist), 0, -Math.sin(this.twist));
      const Pq = this.bones.hips.quaternion.clone();
      for (const [b, k] of [[this.bones.spine, 0.4], [this.bones.chest, 0.6]]) {
        const ax = side.clone().applyQuaternion(Pq.clone().invert());
        bend(b, new THREE.Quaternion().setFromAxisAngle(ax, -k * this.pitch));
        Pq.multiply(b.quaternion);
      }
    }
    // what he looks at (setLookAt): the head turned part of the way, the eyes the rest (faceAnim.js)
    this.turnHead(dt, bend);
    // leaning into a strong wind (windLean: [forward, left] radians, set by render/bodyWeatherFx.js from
    // sim/bodyWeather.js): the spine and chest about his side and front axes, over the clip
    const wl = this.windLean;
    if (wl && (wl[0] || wl[1]) && this.shown !== 'die') {
      const hq = this.bones.hips.quaternion.clone().invert();
      const ax = new THREE.Vector3(1, 0, 0).applyQuaternion(hq), az = new THREE.Vector3(0, 0, 1).applyQuaternion(hq);
      for (const [b, k] of [[this.bones.spine, 0.45], [this.bones.chest, 0.55]])
        bend(b, new THREE.Quaternion().setFromAxisAngle(ax, wl[0] * k).multiply(new THREE.Quaternion().setFromAxisAngle(az, -wl[1] * k)));
    }
    // how he carries himself (his body's posture, sim/body.js; PLAN3 FH): each bone bent in its own frame, over the clip
    if (this.postQ && this.shown !== 'die') {
      for (const [b, q] of this.postQ) b.quaternion.multiply(q);
      this.postBent = this.postQ;
    }
    // the hand torch held by the left arm over the clip; the weapon light's beam (ai/flashlight.js)
    this.holdTorch();
    this.placeLampBeam();
    const u = this.mat.userData.uHit;
    if (u.value > 0) u.value = Math.max(0, u.value - dt * 3.5);
    // muzzle flash: told (flashUntil) or from the firing clips
    const a = this.current;
    const hasRifle = this.armed && (this.weapon === 'secondary' || (this.weapon === 'primary' && !this.parts.rifle.userData.pivot));
    const firing = this.autoFlash && (this.shown === 'shoot' || this.shown === 'crouchShoot' || this.shown === 'kneelShoot' || this.shown === 'proneShoot' || this.shown === 'sitShoot') && a;
    const pk = this.weapon === 'secondary' ? (this.sidearm === 'pistol' ? 'pistol' : 'carbine') : this.primaryKind;
    this.flash.position.copy(rl2w(gunAlong(pk, 'flash'), pk === 'pistol' ? 0.012 : 0.045, 0));
    if (this.primaryKind === 'shotgun') this.updatePump();
    if (this.loadout === 'torch') this.updateFlame(dt);
    this.updateDrone(dt);
    const on = hasRifle && ((firing && a.time % 0.12 < 0.04) || this.flashUntil > this.clock);
    this.flash.visible = !!on;
    if (on) {
      this.flash.material.rotation = Math.random() * 6;
      this.flash.scale.setScalar(0.16 + Math.random() * 0.12);
    }
    // the grenade: in the hand, then thrown
    if (this.shown === 'throwGrenade' && a) {
      this.nade.visible = a.time > THROW_HOLD[0] && a.time < THROW_HOLD[1];
      if (!this.released && a.time >= THROW_RELEASE) {
        this.released = true;
        const p = new THREE.Vector3();
        this.nade.getWorldPosition(p);
        this.onRelease?.(p, this);
      }
    } else this.nade.visible = false;
    // the shuriken: in the hand, then thrown (onShurikenRelease(worldPos, figure) at SHURIKEN_RELEASE)
    if (this.shown === 'throwShuriken' && a) {
      this.star.visible = a.time > SHURIKEN_HOLD[0] && a.time < SHURIKEN_HOLD[1];
      if (this.sword) this.sword.visible = !this.star.visible;
      if (!this.released && a.time >= SHURIKEN_RELEASE) {
        this.released = true;
        const p = new THREE.Vector3();
        this.star.getWorldPosition(p);
        this.onShurikenRelease?.(p, this);
      }
    } else {
      this.star.visible = false;
      if (this.sword) this.sword.visible = true;
    }
    // the flash-bang: off the belt, in the hand, bowled (onFlashRelease(worldPos, figure))
    if (this.shown === 'throwFlash' && a) {
      this.flashHand.visible = a.time > FLASH_HOLD[0] && a.time < FLASH_HOLD[1];
      this.flashBelt.visible = a.time <= FLASH_HOLD[0];
      if (!this.released && a.time >= THROW_FLASH_RELEASE) {
        this.released = true;
        const p = new THREE.Vector3();
        this.flashHand.getWorldPosition(p);
        this.onFlashRelease?.(p, this);
      }
    } else {
      this.flashHand.visible = false;
      this.flashBelt.visible = this.kitFlags?.flash !== false && this.webbing; // (none left in his loadout: setLoadout; only on a soldier, WP-BLANKBODY, WP-REBASE)
    }
    // the weapon dropped (dropWeapon): it leaves his hands, he is bare-handed
    if (this.dropping && this.shown === 'dropWeapon' && a && a.time >= DROP_T) {
      const { part, physics, scene } = this.dropping;
      this.dropping = null;
      this.weapon = 'fists';
      const f = new THREE.Vector3(Math.sin(g.rotation.y), 0, Math.cos(g.rotation.y));
      if (physics && scene) this.detach(part, physics, scene, f.multiplyScalar(0.5).add(new THREE.Vector3(0, 0.3, 0)));
    } else if (this.dropping && this.shown !== 'dropWeapon') this.dropping = null;
    // picking up (pickUp): his again at the grab
    if (this.picking && this.shown === this.picking.clip && a && a.time >= PICK_T[this.picking.clip]) {
      const names = this.picking.names;
      this.picking = null;
      this.reequip(names);
    } else if (this.picking && this.shown !== this.picking.clip) this.picking = null;
    // the knife: in the hand from the moment he grips it until he lets go in the sheath
    let inHand = this.weapon === 'knife' || this.ccHeld === 'knife';
    if (a && this.shown === 'drawKnife') inHand = a.time >= KNIFE_T.grab;
    else if (a && this.shown === 'sheathKnife') inHand = a.time < KNIFE_T.release;
    // (sheathed: drawn by his kit and outfit, holdKnife; under an outfit's clothes its grip had stood out at the pirate's
    // back right hip, a dark round knob in the lead's shot, FEAT-361)
    this.holdKnife(inHand);
    // the rifle's sling goes with the rifle (not with the carbine on the weapon bone)
    if (this.loadout !== 'torch' && this.loadout !== 'unarmed') this.sling.visible = this.parts.rifle.parent === this.bones.weapon && PRIMARY_MESH[this.primaryKind] !== 'own';
    const fast = this.shown === 'fastRope';
    const roped = fast || this.shown === 'rappel' || this.shown === 'rappelQuick' || this.shown === 'rappelHold' || this.shown === 'placeBreaker' || (this.shown === 'windowSwing' && a && a.time < WINDOW.swing * 0.8) || this.shown === 'rappelStart' || (this.shown === 'rappelEnd' && a && a.time < 1.0);
    this.rope.visible = !!roped;
    if (roped) this.updateRope(fast);
    // a pose laid over the clip (setIKPose): the torso leant, the hands and feet put on their points
    if (this.ikHand) this.ikHand = null;
    if (this.ikPose) this.applyIKPose();
    // (his hands on what they touch: a bar top, a door, a rail: the contact his action sets, operator/handReach.js, AAA-23)
    handReach(this, dt);
    // the Agent tab's kit over his clip (operator/kitGear.js): a blade sheathed or drawn, the shield's grip in his left
    // hand, a dead arm hanging, a stiff leg, the crutch
    if (this.kitGear || this.sword) kitPose(this);
    // (the bow: on his back or in his left hand, its string on the draw hand: operator/bowRig.js, FEAT-216)
    if (this.sword?.userData.bow) bowStep(this, dt);
    // (the crossbow: its string at the latch with a bolt laid, snapped forward at a shot (loose), spanned again: operator/crossbowRig.js)
    else if (this.sword?.userData.kind === 'crossbow') crossbowStep(this, dt, HAND_GRIP, spanFoot());
    // (a banner spear's banner live cloth, flying in the wind at him and swinging as he goes: operator/bannerCloth.js, FEAT-243)
    else if (this.sword?.userData.kind === 'bannerSpear') bannerStep(this, dt);
    // (the blowpipe, FEAT-239: on his back once he has used it or carries it (carriesPipe: his kit's gear.pipe, operator/kitGear.js), in his hands through its clips: operator/blowpipeRig.js)
    if (!this.pipe && (this.shown === 'blowTake' || this.shown === 'blowShot' || this.carriesPipe)) {
      this.pipe = makePipe();
      this.pipeBack = pipeBack(REST.chest);
      this.pipe.position.copy(this.pipeBack.p);
      this.pipe.quaternion.copy(this.pipeBack.q);
      this.bones.chest.add(this.pipe);
    }
    if (this.pipe) pipeStep(this, dt, this.pipeBack);
    // the kit worn on his back and chest kept on it wherever the pose bends his back (operator/kitFollow.js)
    followKit(this, trunk);
    // (what he holds kept clear of his shield and his own body, over the kit's pose: operator/heldItems.js, FEAT-271)
    if (this.kitClear) clearHeld(this);
    // (a firearm in his hands: a wrist its clip bends past what a wrist does eased, the hands on their grips)
    if (this.armed && (this.weapon === 'primary' || this.weapon === 'secondary') && this.detail !== false) easeWrists(this);
    // (what he carries of the 📦 Objects library: his hands on it, objects/carry.js)
    if (this.carried?.length) carryPose(this);
    // (a phone in his hand through the phone clips, his fingers on it close up, his lips on the call: operator/phoneHold.js, FEAT-458)
    if (this.phoneObj || String(this.shown ?? '').startsWith('phone')) phoneStep(this, dt);
    // (WP-EMOLANE: a clip held by the Rig's transport gets no time, but its emotion keys scrubbed in the lane move his face
    // live: the stage gives the face its own time then, faceHeldDt; 0 or unset everywhere else)
    this.updateFace(dt > 0 ? dt : this.faceHeldDt || 0);
    // (WP-RIVULETS: his wet skin's rivulets running down close up, by his rung (just set by updateFace's ladderStep): operator/bodyWeatherFig.js)
    rivuletsOnFigure(this, dt);
    // (his fat and muscle swinging against his bones: the close rung's, PLAN3 FH)
    this.jiggleStep(dt);
    // (a waistband and a seat pressing his flesh, his garments on it with it: FEAT-24)
    this.pressStep(dt);
    // (his fingers, toes and working muscles by the ladder and his rig file: operator/figureDetail.js, FEAT-202)
    detailStep(this, dt);
    // (FEAT-368: the rings on his fingers on the fingers' own bones while they are made, operator/headJewels.js)
    if (this.jewels) followFingerJewels(this);
    // (FEAT-435: a finger's bandage on the finger's own bone while they are made, operator/bandages.js)
    if (this.bandages?.fingers) followFingerBandages(this);
    // (his groomed hair: its level of detail, the wind and his motion, the weather: operator/hairGroom.js)
    this.hair?.update(dt);
    // (under a helmet, a hood, a balaclava: none of it)
    if (this.kitGear?.hidesHair) kitHair(this);
    // (under a head cloth of his clothes by patterns, the bandana (FEAT-361, WP-PIRATEKIT): his scalp's hair while it is
    // drawn; its own update shows it again once the cloth is off (its level of detail looked at afresh))
    const clothHid = !!this.cloth?.hidesHair;
    if (clothHid) clothHair(this);
    else if (this.clothHidHair && this.hair) this.hair.lodNow = null;
    this.clothHidHair = clothHid;
    // (his clothes by patterns: baked or live by distance and tier, the weather: operator/clothFigure.js)
    this.cloth?.update(dt);
    // (no clothes by patterns: his kit fitted to his body as drawn all the same, near; WP-FIT5, operator/kitFit.js)
    if (!this.cloth?.items?.length) kitBare(this);
  }

  /**
   * His face for this frame (faceAnim.js): its level of detail by the camera's distance and the
   * quality tier (faceView, set by the view; none set, a lab or a test: everything), then its
   * pose. Away from the camera nothing runs: the level is the only work. A figure on its low
   * meshes (setDetail) has no face parts to move.
   */
  updateFace(dt) {
    const F = this.face;
    // (his rung of the ladder first: what the face, the skin, the hair and the cloth may have this frame)
    const R = this.ladderStep();
    let lv = 2;
    if (!this.detail) lv = 0;
    else if (!this.faceCloseUp && faceView.on) lv = faceLod(R.d, faceView, { now: this.faceLevel });
    lv = Math.min(lv, R.allows.face);
    this.faceLevel = lv;
    // (WP-SKINTONE: his body's chill his face's cold, the goose bumps' ramp (applyLadder); the nearest figure's melanin the screen's
    // SSS kernel's, render/skinSSS.js: one kernel a frame, the face filling it the one that matters)
    F.chill = Math.min(1, Math.max(0, ((this.bwOwner?.chill ?? 0) - 0.25) / 0.45));
    if (Number.isFinite(R.d) && (R.d <= SSS_STATE.nearD || SSS_STATE.near === this)) (SSS_STATE.near = this), (SSS_STATE.nearD = R.d), (SSS_STATE.melanin = this.melanin ?? null);
    if (lv === 2) faceView.full++;
    else if (lv === 1) faceView.blinking++;
    F.update(dt, lv);
    // (FEAT-351, WP-NECK2: the neck answering his head's turn in his own program, from the near rung up: the sculpted head's
    // neck moved, the creases in the skin, the trapezius; uFE.z, uFE.w: sim/neckTurn.js neckShadeOf, operator/neckShade.js)
    if (lv > 0) neckShadeOf(this.headTurnNow(_nt), NECK_TURN, _ns), (F.E[2] = _ns[0]), (F.E[3] = _ns[1]);
    else F.E[2] = F.E[3] = 0;
    // (FEAT-347: his tears running down his face close up, operator/faceTears.js; further out the painted track)
    if (lv === 2) tearStep(this, dt);
    else clearTears(this);
    if (lv === 2) sweatStep(this, dt);
    else clearSweat(this);
    // (FEAT-348: his eyes' own life at level 2: the pupil by the light and the focus, the vergence, a lazy eye, tiredness; eyeAim.js)
    stepEyes(this, dt, lv, _fo, _fz, _fy);
    // (his ICT head, AAA-1 A5, FEAT-248: his own at the close rung, its shapes by the face's pose; a still shared copy at
    // the near rung; its far rung beyond, and before its files are read: WP-NOSCULPTHEAD, operator/ictFar.js)
    const ictShown = this.ictStep(lv, dt);
    if (ictShown && lv === 2 && this.ictHead && this.ictMesh?.geometry === this.ictHead.geometry) {
      // (FEAT-368: the head jewellery following his skin as it moves, operator/headJewels.js)
      if (this.ictHead.pose(F, this.mat?.userData?.garment?.uTE?.value?.subarray(TONGUE_TE, TONGUE_TE + 8) ?? null)) (followHeadJewels(this), followBraces(this));
      // (FEAT-351: the neck answering the head's turn, his own copy only: operator/neckBend.js; the neck's muscles and
      // Adam's apple his face's, sim/headShape.js)
      const I = this.ictHead;
      if (!I.neckBend) (I.neckBend = new NeckBend(I)), (I.neckVals = shapeValues(this.faceNow, this.faceCtxNow));
      I.neckBend.set(this.headTurnNow(), I.neckVals);
      // (FEAT-476: his marks' swelling, the black eye's puffy lids, the split lip's, the nose's: his own copy only,
      // operator/faceMarksFig.js; the near rung's shared still copy and the far meshes none)
      if (this.faceMarks || I.swell) faceSwellStep(this);
    }
    // (WP-FACEFOLDS, FEAT-463 stage 2: the wrinkles deepened by the face's action units, each side its own: his own ICT head's
    // shapes as mixed at the close rung, the pose at the near rung's still copy, none past face.json wrinkles.folds.rung (only the
    // age's own lines there); faceWrinkles.js foldWeights into his head's uWrk)
    const wk = this.ictMat?.userData.uWrk?.value;
    if (wk) foldsOf(this.ictHead && this.ictMesh?.geometry === this.ictHead.geometry ? this.ictHead.aus : poseAUs(F.B, F.G, _au), ictShown && R.rung <= FOLD_RUNG, wk);
    // (FEAT-377, WP-HEADCLOTH2: his head's skin as cloth on his own moving ICT head, the close rung's, by the rules' budget
    // of figures a frame (headCloth.json game); off the rung its moves taken off: operator/headClothFig.js; WP-HEADCLOTH4: his
    // lips and teeth collide by his rung, headCloth.json collide)
    if (ictShown || this.headCloth) figureSkinCloth(this, dt, ictShown && lv === 2 && this.ictMesh?.geometry === this.ictHead?.geometry, R.rung);
    // (WP-DISPLACE, FEAT-494: his own refined copy's new vertices following all that moved his originals this frame, operator/ictHead.js refine)
    if (ictShown && this.ictHead?.S && this.ictMesh?.geometry === this.ictHead.geometry) this.ictHead.refine();
    // (FEAT-376: his braces drawn on his own moving ICT head only)
    showBraces(this, lv);
    // (FEAT-337, WP-HEADID: MakeHuman's eyes and teeth on his looks, face.mhEyes, face.mhTeeth: on his own ICT head, painted his)
    if (this.mhET || this.faceNow?.mhEyes || this.faceNow?.mhTeeth) wearMhEyesTeeth(this);
    // (the close eye, FEAT-233 T4+T5: the lash cards, the tear line, the caruncle and the occlusion shell in place of the
    // wedge lashes, where his rung and the tier allow it (figureLadder.eyes 2) and his eyes are bare: faceRig.js EYE_PART)
    if (lv === 2 && F.eyes && R.allows.eyes > 1) F.G[3] = 2;
    // (the teeth close up, FEAT-233 T2: a mesh a tooth and the gums faded in over the strip where his rung and the tier allow it
    // (figureLadder.teeth); at once with no view (a lab, a test) or held in a close-up; faceTeeth.js)
    const TE = this.mat?.userData?.garment?.uTE?.value;
    if (TE) {
      const want = lv === 2 && R.allows.teeth > 0 ? 1 : 0, s = TE[TEETH_SHOW];
      if (s !== want) TE[TEETH_SHOW] = !faceView.on || this.faceCloseUp ? want : want > s ? Math.min(1, s + dt / TEETH_TC.FADE) : Math.max(0, s - dt / TEETH_TC.FADE);
    }
  }
  /** His state for his face (faceAnim.js expressionOf: { dead, hurt, shouting, suppressed, afraid, firing, straining, angry }) or an expression's name; amount how strongly it shows (0..1.5, FEAT-354). */
  setFaceState(s, amount = 1) {
    this.face.setState(s, amount);
    return this;
  }
  /**
   * (WP-EMOKEYS) An emotion shown over his state's face for a while, eased in and out (faceAnim.js FaceAnim.feel: name,
   * amount 0..1.5, o { for s, easeIn, easeOut, side }; emotionKeys.json's where left out); null: none. A man of a world is
   * made to feel on its clock instead (e.feel: sim/emotionKeys.js feelAgent).
   */
  feel(name, amount = null, o = {}) {
    this.face.feel(name, amount, o);
    return this;
  }
  /** A line said: his lips move with its text over dur seconds (none: by its length); { text, dur } objects are said once each. */
  say(text, dur = null, voice = null) {
    this.face.speak(text, dur, voice);
    return this;
  }
  /**
   * His tongue's own motion (FEAT-233 T9: 'flick', 'pant', 'lick', 'shot', 'curl'; people/body/tongueSet.js), timed by his face's
   * tongue set (looks.face.tongue; none: a human's, whose lick and curl it has, the rest by their defaults); once, or
   * { loop: true } (a pant loops); null: stopped. Seen close up only (his face's level 2), as speech.
   */
  tongueMotion(name, o = {}) {
    this.face.tongueMotion(name, this.tongueSetNow ?? HUMAN_TONGUE, o);
    // (FEAT-373: a lick wets his lips, and in the cold wind chaps them a little more: sim/lipCracks.js)
    if (name === 'lick') (lipLick(this.bwOwner?.lips ?? (this.lipState ??= createLips()), this.bwOwner?.env ?? {}), applyLips(this));
    return this;
  }
  /** A captured face over his own (ARKit blendshapes by name: a lip-sync track's frame, faceAnim.js faceFromArkit) or null. */
  setFaceCapture(bs) {
    this.face.setCapture(bs);
    return this;
  }
  /** A captured track played on his face (a lip-sync track's frames [{ t, blendshapes }]; faceAnim.js playCapture), or null. */
  playFaceTrack(frames, o = {}) {
    this.face.playCapture(frames, o);
    return this;
  }
  /**
   * (FEAT-355) a point of his head (head-local m: x his left, y up, z forward, the ICT head's frame, sculpt.js P.H) in the
   * world as his head is now: the face test frames his face by it.
   */
  headPoint(x, y, z, out = new THREE.Vector3()) {
    const hb = this.bones.head;
    hb.updateWorldMatrix(true, false);
    const q = headToFig(x, y, z);
    return hb.localToWorld(out.set(q[0] - REST.head.x, q[1] - REST.head.y, q[2] - REST.head.z));
  }
  /** What he looks at: a world point (THREE.Vector3; kept, so it may move) or null. */
  setLookAt(p) {
    this.lookTarget = p ?? null;
    if (!p) this.face.lookAt(null);
    return this;
  }
  /**
   * His head turned and held (FEAT-351): [yaw, pitch, roll] radians (yaw + to his left, pitch + up, roll + his left ear to
   * his left shoulder; sim/neckTurn.js) or { yaw, pitch, roll }, laid over the clip and any look, within the neck's limits
   * (rules/neckTurn.json); null: let go. The neck's muscles answer at the close rung (operator/neckBend.js).
   */
  setHeadPose(t) {
    if (t && !Array.isArray(t)) t = [t.yaw ?? 0, t.pitch ?? 0, t.roll ?? 0];
    this.headPose = t && t.some((v) => +v) ? clampTurn(t) : null;
    return this;
  }
  /* ------------------------------------------------------------ the ladder on a figure (PLAN3 ET) */

  /**
   * His rung of the one ladder for a human (render/people.js RUNG, rungAllows) this frame: CLOSE (among the tier's
   * closeN nearest within its close reach, people.close: a long lens nearer; held in a close-up: always), NEAR (his full
   * sculpt), FIGURE (his low meshes). → { rung, d (m from the camera to his head), allows }; kept in this.rung,
   * this.rungAllows. What each feature reads: the face (updateFace), the hair (hairGroom.js), the cloth (clothFigure.js),
   * the skin (applyLadder: its uniforms), the jewellery.
   */
  ladderStep() {
    let d = 0, close = true;
    if (faceView.on) {
      const e = this.group.matrixWorld.elements;
      const k = Math.hypot(e[0], e[1], e[2]) || 1;
      d = Math.hypot(e[12] + e[4] * 1.6 - faceView.x, e[13] + e[5] * 1.6 - faceView.y, e[14] + e[6] * 1.6 - faceView.z) / k;
      close = this.detail && (this.faceCloseUp ? people.close(this, 0) || true : people.close(this, d / (faceView.zoom || 1), faceView.near));
    }
    // (a rung forced (the Rig's View › LOD preview: people.force) over a close-up too)
    if (people.force != null) close = this.detail && people.force === RUNG.CLOSE;
    const rung = !this.detail ? RUNG.FIGURE : close ? RUNG.CLOSE : RUNG.NEAR;
    // (eyes of his own to move: a seaman's bare head, or anyone drawn bare under clothes by patterns (operator/clothFigure.js:
    // the bare body's face has the rig's eyes); a soldier's are behind his glasses)
    // (FEAT-198: the soldier's face has eyes of its own under the sunglasses he wears; bare-eyed: they move)
    const eyes = !!(this.A.sailor || this.cloth?.bare || !this.glasses);
    if (this.face.eyes !== eyes) (this.face.eyes = eyes), (this.face.dirty = true);
    if (rung !== this.rung || !this.rungAllows || this.rungTier !== LIVE.figureLadder) {
      this.rung = rung;
      this.rungTier = LIVE.figureLadder;
      this.rungAllows = rungAllows(rung, peopleTier());
    }
    this.rungMaterials();
    this.applyLadder();
    // (WP-BODYHAIR, FEAT-379: his short body hair as cards over the painted hair, the close rung only: operator/bodyHairFig.js)
    stepBodyHair(this, rung === RUNG.CLOSE, d);
    return { rung, d, allows: this.rungAllows };
  }
  /**
   * (FEAT-460, WP-SIGHT) his eyes by his sight (sim/eyeSight.js: his looks' sight, else his age's): the lens's haze on his face
   * (operator/faceAnim.js eyesM: uFM), the arcus's ring and the pupil's slowness on his eyes' life (operator/eyeAim.js stepEyes).
   */
  applySight(sight = sightOf(this.looks, this.body)) {
    const k = eyeLookOf(sight, yearsOfLooks(this.looks, this.body));
    this.eyeSight = sight;
    this.eyeArcus = k.arcus;
    this.face?.setLife({ haze: k.haze });
    return this;
  }
  /** His life besides his pose (operator/faceAnim.js lifeOf: tears, red eyes, flush, a blind eye, freckles, fear's goosebumps; bruises [{ zone, age }]; his sight, FEAT-460). */
  setLife(s = {}) {
    // (FEAT-460: an agent's own sight, lifeOf's, over his looks')
    if (Number.isFinite(s.sight) && s.sight !== this.eyeSight) this.applySight(s.sight);
    this.face.setLife(s);
    this.fearGoose = s.goose ?? 0;
    // (FEAT-348: his eyes' tiredness and crying's red, operator/eyeAim.js; any left out kept)
    if (s.tired != null) this.eyeTired = s.tired;
    if (s.cryRed != null) this.eyeCryRed = s.cryRed;
    if (s.bruises) this.bruises = s.bruises;
    if (s.faceMarks) this.setFaceMarks(s.faceMarks);
    return this;
  }
  /**
   * (FEAT-476) His marks of close combat now (sim/faceMarks.js faceMarksOf: a nosebleed, a split lip, a black eye): the black
   * eye's lid shut by its swelling at once; the skin's slots at his next ladder step (showBruises), his own head's swelling
   * at the close rung (updateFace: operator/faceMarksFig.js faceSwellStep), the blood on his trace map (faceMarksOn: the
   * game's render/bodyWeatherFx.js, the Rig's stage, human.html).
   */
  setFaceMarks(list) {
    const L = list ?? [];
    const key = L.map((m) => m.kind + m.side + (+m.sev).toFixed(2) + ':' + (+m.age).toFixed(4)).join(',');
    if (key === this.faceMarksKey) return this;
    this.faceMarksKey = key;
    this.faceMarks = L.length ? L : null;
    const [l, r] = faceMarkLids(L);
    this.face?.setSwellLids(l, r);
    return this;
  }
  /**
   * (WP-OPCOMPILE2) His body's and head's program by his rung: the close one (this.mat, this.ictMat: operator/shader.js) at the
   * close rung only, the near one (this.nearMat, this.ictNearMat: shader.js makeOperatorNearMaterial, without what only the close
   * rung draws, the same pixels at its rungs) at the near rung and further. The close program is compiled once someone is close
   * (render/asyncCompile.js: his near program drawn meanwhile, userData.standInFirst). Every mesh of his drawn with the one is
   * given the other (his body's parts, the sling, the carrier); his ICT head's at its next ictMeshOn. The uniforms are the same
   * holders: nothing else to copy. close: whether he is at the close rung.
   */
  rungMaterials(close = this.rung === RUNG.CLOSE) {
    const want = close ? this.mat : this.nearMat, was = close ? this.nearMat : this.mat;
    if (!want || this.matNow === want) return false;
    this.matNow = want;
    this.group.traverse((o) => {
      if (o.material === was) o.material = want;
    });
    if (this.ictMesh && this.ictMat) {
      const hw = close ? this.ictMat : (this.ictNearMat ??= makeOperatorNearMaterial(this.ictMat));
      if (this.ictMesh.material === (close ? this.ictNearMat : this.ictMat)) this.ictMesh.material = hw;
    }
    return true;
  }
  /**
   * (ladderStep's) the rung on his material and parts: the skin's (uSkM.z: 1 none, 2 baked colours, 3 the fine detail;
   * uSkM.w the goosebumps, the close rung only: his chill, sim/bodyWeather.js, or fear), his bruises in the scars' free
   * slots, his jewellery shown or not.
   */
  applyLadder() {
    const A = this.rungAllows, U = this.mat?.userData;
    const S = U?.uSkM?.value;
    if (S) {
      S[2] = A.skin + 1;
      const chill = this.bwOwner?.chill ?? 0;
      const g = Math.max(Math.min(1, Math.max(0, (chill - 0.25) / 0.45)), this.fearGoose ?? 0);
      S[3] = A.skin >= 2 ? g : 0;
      this.goose = S[3];
    }
    // (FEAT-476: his face's marks in the slots at rungs ≤ faceMarks.json lod.slots: shown again as he crosses it)
    // (and again when his head at rest is another: the marks snapped to his face as it is, operator/faceMarksFig.js snapHead)
    const fmNear = !!this.faceMarks && (this.rung ?? 0) <= FACE_MARKS.lod.slots;
    const fmRest = fmNear ? this.ictHead?.rest ?? this.ictNear ?? null : null;
    if (this.bruises !== this.bruisesShown || this.woundSlots !== this.woundsShown || this.faceMarks !== this.faceMarksShown || fmNear !== this.faceMarksNear || fmRest !== (this.faceMarksRest ?? null) || (S && this.bruiseSlots && S[0] !== this.bruiseSlots)) this.showBruises();
    const jk = this.jewelList();
    // (FEAT-368: the head jewellery's points snapped to his head at rest: again when his head's shape changes)
    if (jk !== this.jewelKey || (jk && this.jewelHead().H !== (this.jewelHeadNow?.H ?? undefined))) this.setJewellery(jk);
    if (this.jewels && this.jewels.visible !== A.jewel) this.jewels.visible = A.jewel;
    // (FEAT-459: what he wears in his hair to its own rung: hairAccessories.json lod.rung, the close and near ones)
    this.jewels?.setHair?.(this.rung != null && this.rung <= HAIR_ACC.lod.rung);
    // (FEAT-291: a piece under his clothes or kit not drawn: operator/kitGear.js jewelsUnder)
    if (this.jewels) jewelsUnder(this);
    // (FEAT-435: his bandages (his looks' and the simulation's) by his rung: operator/bandages.js)
    bandagesStep(this);
    // (the kit's small things: the close and near rungs, operator/kitGear.js; and what he wears by default)
    kitLadder(this);
  }
  /**
   * His wounds where he was hit (this.woundSlots: sim/hitMarks.js woundSlots, operator/hitMarksFig.js; FEAT-273) and then his
   * bruises (this.bruises [{ zone: head, torso, armL, armR, legL, legR, age 0 fresh .. 1 old }]) in the scars' slots left free
   * (skinShader.js: a wound b.w > 0, a bruise a width < 0). (FEAT-462 WP-BODYSCARS) The slots are four: a wound takes the last
   * scar's slot while it shows (the scars put back when it goes: operator/sculptLayers.js bodyScarsOn); a bruise only a free one.
   */
  showBruises() {
    if (this.scarsDisplaced) (this.scarsDisplaced = false), bodyScarsOn(this);
    this.bruisesShown = this.bruises;
    this.woundsShown = this.woundSlots;
    // (FEAT-476: his face's marks after his wounds, as they are: a split lip a wound, a black eye a bruise round the eye
    // socket, operator/faceMarksFig.js; past lod.slots none)
    this.faceMarksShown = this.faceMarks;
    this.faceMarksNear = !!this.faceMarks && (this.rung ?? 0) <= FACE_MARKS.lod.slots;
    this.faceMarksRest = this.faceMarksNear ? this.ictHead?.rest ?? this.ictNear ?? null : null;
    const FM = this.faceMarksNear ? faceMarkSlots(this, this.faceMarks) : [];
    const U = this.mat?.userData;
    if (!U?.uScA) return;
    const a = U.uScA.value, b = U.uScB.value, S = U.uSkM.value;
    // (the scars sculptLayers.js put: its count (applySkin's scarBase), else the slots with a width > 0 from the start)
    let n = 0;
    if (U.scarBase != null) n = Math.min(4, U.scarBase);
    else while (n < 4 && a[n * 4 + 3] > 0 && !(b[n * 4 + 3] > 0)) n++;
    const nw = Math.min(4, this.woundSlots?.length ?? 0);
    if (n > 4 - nw) (n = 4 - nw), (this.scarsDisplaced = true);
    // (FEAT-476: his face's marks take the scars' slots as his wounds do, after them)
    const nf = Math.min(4 - nw, FM.length);
    if (n > 4 - nw - nf) (n = 4 - nw - nf), (this.scarsDisplaced = true);
    for (let i = n; i < 4; i++) a.fill(0, i * 4, i * 4 + 4), b.fill(0, i * 4, i * 4 + 4);
    for (const W of [...(this.woundSlots ?? []), ...FM].slice(0, 4 - n)) {
      a.set(W[0], n * 4);
      b.set(W[1], n * 4);
      n++;
    }
    for (const B of (this.bruises ?? []).slice(0, 4 - n)) {
      const P = BRUISE_AT[B.zone];
      if (!P) continue;
      a.set([P[0], P[1], P[2], -(P[3] * (B.size ?? 1))], n * 4);
      b.set([P[0], P[1] + 0.001, P[2], Math.max(0, Math.min(1, B.age ?? 0))], n * 4);
      n++;
    }
    S[0] = n;
    this.bruiseSlots = n;
  }
  /**
   * His jewellery (his looks' jewellery: a list of 'necklace', 'chain', 'earrings', 'studs', 'bracelet', 'nose', 'brow', 'lip',
   * 'ring', 'ringR'): their 📦 objects on his bones (operator/kitGear.js wearJewellery); drawn at the close rung only
   * (applyLadder), its silhouette nothing.
   */
  setJewellery(list = null) {
    this.jewelKey = list;
    wearJewellery(this, list, this.looks?.metal ?? null, this.jewelHead());
    // (FEAT-459: his hair made again when what he wears in it changes, pressed under it: operator/hairGroom.js withPress; a groom
    // being brushed (the Rig's Groom tab) takes it when it is set again)
    const H = this.hair;
    if (H && H.mode === 'set' && (H.G?.pressKey ?? '') !== pressKey(pressOf(list))) H.set({ ...(H.looks ?? this.looks ?? {}), jewellery: list ?? undefined });
    return this;
  }
  /**
   * The jewellery he wears (FEAT-361, WP-PIRATEKIT): his looks' own and his outfit's (people/kit/outfits.js outfitDress
   * jewellery: the pirate's gold hoop at his left lobe), the outfit's piece in its own places: a piece of his of the same
   * kind kept at its other points (his studs: the right one), an old kind's object of that kind left off; the same list
   * while neither changes (the ladder dresses him again when it is another).
   */
  jewelList() {
    const own = this.looks?.jewellery ?? null, of = this.outfitDressed?.jewellery ?? null;
    if (!of) return own;
    const J = this.jewelListNow;
    if (J && J.own === own && J.of === of) return J.list;
    const mine = Array.isArray(own) ? own : typeof own === 'string' ? own.split(/[ ,]+/).filter(Boolean) : [];
    const taken = new Map();
    for (const e of of) {
      const k = jewelModelOf(jewelEntry(e).id)?.kind;
      if (k) taken.set(k, new Set([...(taken.get(k) ?? []), ...entryPoints(e)]));
    }
    const kept = [];
    for (const e of mine) {
      const E = jewelEntry(e), T = taken.get(jewelModelOf(E.id)?.kind);
      if (!T) {
        kept.push(e);
        continue;
      }
      if (!isHeadJewel(E.id)) continue;
      for (const p of entryPoints(E)) if (!T.has(p)) kept.push(`${E.id}@${p}${E.metal ? ':' + E.metal : ''}`);
    }
    const list = [...of, ...kept];
    this.jewelListNow = { own, of, list };
    return list;
  }
  /** (setJewellery's) his head for the head jewellery (FEAT-368, operator/headJewels.js): its model, and the ICT head's shape at rest and its skin's vertices. */
  jewelHead() {
    const I = this.ictHead ?? this.ictNear, D = ictHeadReady();
    if (this.headModelNow() !== 'ict' || !I?.H || !D) return { model: 'sculpted' };
    const hn = D.parts.find((p) => p.name === 'headNeck');
    return { model: 'ict', H: I.H, n: hn ? hn.s + hn.c : 0 };
  }

  /**
   * (update's) his neck and head turned (FEAT-351, sim/neckTurn.js): part of the way to lookTarget (the look's share within
   * its comfortable reach; the eyes the rest, faceAnim.js) plus a held pose (setHeadPose), within the neck's limits, eased;
   * split between the neck bone and the head (the head's share by the rules: the top of the neck turns the head most).
   * WP-TONGUESNEEZE (FEAT-457): his face's own over it, not eased again (faceAnim.js FaceAnim.head: an emotion's tilt, a
   * sneeze's draw back and throw forward; FaceAnim.lean: his trunk leant, the spine and chest by faceLife.json once.lean).
   */
  turnHead(dt, bend) {
    const T = this.headTurn, LK = NECK_TURN.look;
    let wy = 0, wp = 0, wb = 0;
    if (this.lookTarget && this.faceLevel >= LK.level && this.shown !== 'die') {
      const hb = this.bones.head;
      // (measured from his head as this frame's pose has it, before this frame's look turns (the neck's, the body's):
      // its world matrix made current here, not whatever an earlier step left it (the last frame's turned head, or
      // operator/groundIK.js's refresh of the un-turned pose: the turn counted twice, WP-FIX7))
      hb.updateWorldMatrix(true, false);
      const v = _fv.copy(this.lookTarget).applyMatrix4(_fm.copy(hb.matrixWorld).invert()).sub(_fo);
      const x = v.dot(_fx), y = v.dot(_fy), z = v.dot(_fz);
      // (behind him: he does not wring his neck)
      if (z > -0.2 * Math.hypot(x, z)) {
        // (the angle from his un-turned body; FEAT-355: within his own reach, face.turn, and past it the chest and spine
        // turn too, slower: sim/neckTurn.js lookSplit)
        const yaw = Math.atan2(x, z), pitch = Math.atan2(y, Math.hypot(x, z));
        // (what is left for the eyes: less the head's and the body's turns as they stand; they lead, the head follows)
        this.face.lookAt(yaw - T[0] - (this.lookBody ?? 0), pitch - T[1]);
        const S = lookSplit(yaw, pitch, lookMaxOf(this.faceNow ?? this.looks?.face));
        [wy, wp] = S.head;
        wb = S.body;
      } else this.face.lookAt(null);
    }
    const H = this.shown !== 'die' ? this.headPose : null;
    const want = clampTurn(H ? [wy + H[0], wp + H[1], H[2]] : [wy, wp, 0]);
    const k = Math.min(1, dt * LK.ease);
    for (let i = 0; i < 3; i++) T[i] += (want[i] - T[i]) * k;
    // (FEAT-355: the body turned toward what is past the neck's reach: the spine and chest about his up, eased slower)
    const LB = LK.body;
    this.lookBody = (this.lookBody ?? 0) + (wb - (this.lookBody ?? 0)) * Math.min(1, dt * LB.ease);
    if (Math.abs(this.lookBody) > 1e-3) {
      bend(this.bones.spine, _fq.setFromAxisAngle(UP, this.lookBody * LB.spine).clone());
      bend(this.bones.chest, _fq.setFromAxisAngle(UP, this.lookBody * LB.chest).clone());
    }
    // (WP-TONGUESNEEZE) his face's own: his trunk's lean (a sneeze's), the head's turn (an emotion's tilt, a sneeze's) over the look
    const live = this.shown !== 'die', FL = live ? this.face.lean : 0, FH = live ? this.face.head : null;
    if (FL) {
      // (about his side as his hips have it, as the wind's lean: + forward)
      const S = FACE_ONCE.lean, ax = _fv.copy(SIDE_X).applyQuaternion(_fq.copy(this.bones.hips.quaternion).invert()).clone();
      bend(this.bones.spine, _fq.setFromAxisAngle(ax, FL * S.spine).clone());
      bend(this.bones.chest, _fq.setFromAxisAngle(ax, FL * S.chest).clone());
    }
    const TT = FH && (FH[0] || FH[1] || FH[2]) ? clampTurn([T[0] + FH[0], T[1] + FH[1], T[2] + FH[2]]) : T;
    if (Math.abs(TT[0]) < 1e-3 && Math.abs(TT[1]) < 1e-3 && Math.abs(TT[2]) < 1e-3) return;
    // (the neck its share; the head what makes the two together the whole turn: the angles of two turns do not add)
    const qN = _fq.setFromEuler(_fe.set(...turnEuler(splitTurn(TT).neck), 'YXZ')).clone();
    const qH = qN.clone().invert().multiply(_fq.setFromEuler(_fe.set(...turnEuler(TT), 'YXZ')));
    bend(this.bones.neck, qN);
    bend(this.bones.head, qH);
  }
  /** His head's turn on his chest as his bones have it now (the clip's, the look's, his posture's): [yaw, pitch, roll] (sim/neckTurn.js). */
  headTurnNow(out = [0, 0, 0]) {
    const q = _fq.copy(this.bones.neck.quaternion).multiply(this.bones.head.quaternion), t = turnOf(q.x, q.y, q.z, q.w);
    out[0] = t[0], out[1] = t[1], out[2] = t[2];
    return out;
  }
  /**
   * A pose over the clip (F7: runtime IK; ai/climb.js's climber on a rock): world points for the
   * hands and feet (null: the clip's), a lean of the torso (radians, + towards his front) and
   * where the knees and elbows point (world directions; default: knees out and forward, elbows
   * out and down). null clears it.
   *   { hands: { L, R }, feet: { L, R }, lean, knee, elbow }   (THREE.Vector3s)
   * Or his whole body placed (a climber: ai/climbAI.js poseOf): `hips` (a world point: his hips
   * bone there) and `torso` (a world direction: the line from his hips up to his neck turned onto
   * it, about his hips: pelvis, legs and all, not only the spine bent), `twist` (radians about
   * that line: his pelvis turned, + his right hip forward; his chest turned most of the way back).
   * Or a rider's (render/riderIK.js): `seat` (a world point: his hip joints' middle put there, the
   * clip's hips moved by as much), `w` ({ seat, hands, feet }: how much of each over the clip's own),
   * `reach` (his back bent down towards the hands' targets when his arms do not reach them: reachFor).
   * `ground` ({ p, n }: a world point of a sloping floor and its normal, a heeling deck): the feet
   * with no point of their own put on it (groundFeet).
   */
  setIKPose(p) {
    this.ikPose = p;
  }
  applyIKPose() {
    const P = this.ikPose;
    const B = this.bones;
    const g = this.group;
    g.updateMatrixWorld(true);
    if (P.torso) {
      // a bone turned by a world rotation q (undone next frame, as the twist and look are)
      const turnBy = (b, q) => {
        const pq = b.parent.getWorldQuaternion(new THREE.Quaternion());
        const ql = pq.clone().invert().multiply(q).multiply(pq);
        b.quaternion.premultiply(ql);
        this.bent.push([b, ql.invert()]);
        b.updateMatrixWorld(true);
      };
      // (his spine straight from the hips to the head, square to the face: whatever stance the clip had)
      for (const b of [B.spine, B.chest, B.neck, B.head]) {
        this.bent.push([b, b.quaternion.clone().normalize()]);
        b.quaternion.identity();
      }
      B.hips.updateMatrixWorld(true);
      const axis = P.torso.clone().normalize();
      const hp = B.hips.getWorldPosition(new THREE.Vector3());
      const line = B.neck.getWorldPosition(new THREE.Vector3()).sub(hp).normalize();
      turnBy(B.hips, new THREE.Quaternion().setFromUnitVectors(line, axis));
      if (P.twist) {
        turnBy(B.hips, new THREE.Quaternion().setFromAxisAngle(axis, P.twist));
        turnBy(B.spine, new THREE.Quaternion().setFromAxisAngle(axis, -P.twist * 0.45));
        turnBy(B.chest, new THREE.Quaternion().setFromAxisAngle(axis, -P.twist * 0.35));
      }
      if (P.hips) {
        this.ikHips ??= B.hips.position.clone();
        B.hips.position.copy(B.hips.parent.worldToLocal(P.hips.clone()));
        B.hips.updateMatrixWorld(true);
      }
    } else if (P.lean) {
      const side = new THREE.Vector3(1, 0, 0);
      for (const [b, k] of [[B.spine, 0.45], [B.chest, 0.55]]) {
        const q = new THREE.Quaternion().setFromAxisAngle(side, P.lean * k);
        b.quaternion.premultiply(q);
        this.bent.push([b, q.clone().invert()]);
      }
      g.updateMatrixWorld(true);
    }
    // (a rider's, render/riderIK.js: his hip joints' middle onto the saddle, the clip's hips moved by
    // as much as that takes, by its weight; w: how much of each target over the clip's own)
    const W = P.w ?? null;
    if (P.seat && (W?.seat ?? 1) > 0) {
      const mid = B.thighL.getWorldPosition(_ikA).add(B.thighR.getWorldPosition(_ikB)).multiplyScalar(0.5);
      const d = _ikB.copy(P.seat).sub(mid).multiplyScalar(W?.seat ?? 1);
      if (d.lengthSq() > 1e-8) {
        this.ikHips ??= B.hips.position.clone();
        B.hips.position.copy(B.hips.parent.worldToLocal(B.hips.getWorldPosition(_ikA).add(d)));
        B.hips.updateMatrixWorld(true);
      }
    }
    // (reach: the hands' targets further than his arms go, his back bent towards them until they do:
    // a rider down to his bars whatever his body, up on the pegs with his hips back)
    if (P.reach && (W?.hands ?? 1) > 0) this.reachFor(P.hands);
    // (a sloping floor under him: the feet the clip leaves free put on it, groundFeet)
    const GF = P.ground && (W?.feet ?? 1) > 0 ? this.groundFeet(P) : null;
    // (the grounded legs back as the clip had them next frame: a clip that does not key them would keep them turned)
    if (GF) for (const s of Object.keys(GF.T)) for (const n of ['thigh', 'shin', 'foot']) this.keepBone(B[n + s]);
    const fwd = new THREE.Vector3(0, 0, 1).transformDirection(g.matrixWorld);
    const up = new THREE.Vector3(0, 1, 0).transformDirection(g.matrixWorld);
    const weigh = (T, end, w) => (w >= 1 ? T : end.getWorldPosition(new THREE.Vector3()).lerp(T, w));
    // (a climber's foot his leg cannot put on its point within the hip's range: his hips moved till it lands, landFeet)
    if (P.limits && P.hips && P.feet && !W) this.landFeet(P);
    for (const s of ['L', 'R']) {
      const out = new THREE.Vector3(s === 'L' ? 1 : -1, 0, 0).transformDirection(g.matrixWorld);
      const wh = W?.hands ?? 1, wf = W?.feet ?? 1;
      const T = wh > 0 ? P.hands?.[s] : null;
      // (a climber's, P.limits: each limb bent about its own hinge within the human range, operator/jointLimits.js, FEAT-267)
      const elb = P.elbow?.[s] ?? out.clone().multiplyScalar(0.8).addScaledVector(up, -0.6).addScaledVector(fwd, -0.3);
      const HD = T && P.handDir?.[s];
      // (a climber's hand on its hold: its grip point (HAND_GRIP: the palm and fingers, not the wrist) put there, the
      // wrist aimed back from it by the hand's turn, a few rounds (the wrist's range may turn the hand): WP-CLIMB4)
      if (HD && P.limits && !W) this.gripOn(s, T, elb, HD, P.wall);
      else if (T) P.limits ? hingeIK(B, s, 'arm', weigh(T, B['hand' + s], wh), elb, { wall: P.wall }) : limbIK(B['upperArm' + s], B['foreArm' + s], B['hand' + s], weigh(T, B['hand' + s], wh), elb);
      // (a climber's hand turned to its grip: palm and fingers, ai/climbTech.js handFrame; his left
      // hand's palm is its bone's −x, the right's +x, the fingers down its −y)
      if (HD) {
        if (!(P.limits && !W)) this.turnHand(s, HD, P.limits);
        // (its fingers on the hold: a climber's crimp, or the hold's own pose; operator/figureDetail.js)
        (this.ikHand ??= {})[s] = HD.pose ?? 'crimp';
      }
      const Fp = wf > 0 ? P.feet?.[s] ?? GF?.T[s] : null;
      const kn = P.knee?.[s] ?? fwd.clone().addScaledVector(out, 0.7).addScaledVector(up, 0.2);
      if (Fp) P.limits ? hingeIK(B, s, 'leg', weigh(Fp, B['foot' + s], wf), kn, { wall: P.wall }) : limbIK(B['thigh' + s], B['shin' + s], B['foot' + s], weigh(Fp, B['foot' + s], wf), kn);
      // (a climber's foot by how it stands: the toe its bone's +z, the sole its −y; ai/climbTech.js footFrame)
      const FD = Fp && P.footDir?.[s];
      if (FD) {
        const y = FD.sole.clone().negate();
        this.orientBone(B['foot' + s], y.clone().cross(FD.toe), y);
      }
      if (Fp && P.limits) this.keepBone(B['foot' + s]), limitEnd(B, s, 'leg');
      // (its sole turned to the floor, as much as it is down on it)
      const q = GF?.Q[s];
      if (q && !P.feet?.[s]) {
        const f = B['foot' + s];
        const want = q.n.clone().multiply(q.clip);
        const pq = f.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
        f.quaternion.copy(pq.multiply(want));
        f.updateMatrixWorld(true);
      }
    }
  }
  /**
   * (applyIKPose's, a climber's) A foot his leg cannot put on its point within the hip's range (a heel hook beside his
   * hip, a drop knee, a foot high and close in: operator/jointLimits.js hingeIK leaves it short), or a hand whose grip his
   * arm does not reach with his shoulder drawn out (the shoulder to the grip point, the hand turned to its hold, less
   * joint.shoulderReach: gripOn draws the shoulder out for the rest; WP-CLIMB4): his hips (his shoulders
   * with them) moved the least way that lands them, at most joint.hipShift, never in towards the wall, no free hand
   * further off its point (a search over the hips' place, the legs bent each try; WP-CLIMB3).
   */
  landFeet(P) {
    const B = this.bones;
    const legs = ['L', 'R'].filter((s) => P.feet[s]);
    const wpos = (b) => b.getWorldPosition(new THREE.Vector3());
    // (each hand's shoulder and the arm's length to the wrist; a hand on a hold: its wrist's point back from the hold by
    // the grip's offset as the hand is turned to it; a free one: no further off its point than it was)
    const sc = B.handL.getWorldScale(_ikB).x, slack = jointLimits().shoulderReach;
    const sh = ['L', 'R'].filter((s) => P.hands?.[s]).map((s) => {
      const S = wpos(B['upperArm' + s]), E = wpos(B['foreArm' + s]), arm = S.distanceTo(E) + E.distanceTo(wpos(B['hand' + s]));
      const HD = P.handDir?.[s];
      const T = HD ? P.hands[s].clone().sub(gripOffset(s, HD, sc)) : P.hands[s];
      return [T, S, arm, HD ? slack : Math.max(0, S.distanceTo(T) - arm), !!HD];
    });
    const legMiss = () => legs.reduce((t, s) => t + Math.max(0, hingeIK(B, s, 'leg', P.feet[s], P.knee?.[s] ?? _ikA.set(0, 0, 1), { wall: P.wall }).reach - LAND_OK), 0);
    const handMiss = (d) => sh.reduce((t, [T, S, arm, m0, on]) => t + LAND_HAND * Math.max(0, S.clone().add(d).distanceTo(T) - arm - m0 - (on ? LAND_OK : 0)), 0);
    const d = new THREE.Vector3();
    if ((!legs.length || legMiss() <= 0) && handMiss(d) <= 0) return;
    const max = jointLimits().hipShift;
    const base = B.hips.getWorldPosition(new THREE.Vector3());
    const at = (d) => {
      B.hips.position.copy(B.hips.parent.worldToLocal(base.clone().add(d)));
      B.hips.updateMatrixWorld(true);
      return legMiss() + handMiss(d) + LAND_MOVE * d.length();
    };
    let cost = at(d);
    for (let st = max / 2; st > 0.004 && cost > LAND_MOVE * d.length() + 1e-4; st /= 2)
      for (let n = 0, moved = true; moved && n < 3; n++) {
        moved = false;
        for (const a of LAND_DIRS)
          for (const sg of [1, -1]) {
            const d2 = d.clone().addScaledVector(a, sg * st);
            if (d2.length() > max || (P.wall && d2.dot(P.wall.n) < -1e-6)) continue;
            const c2 = at(d2);
            if (c2 < cost - 1e-5) (cost = c2), d.copy(d2), (moved = true);
          }
      }
    at(d);
  }
  /** (a climber's) His hand turned to its grip (HD: palm and fingers, world; ai/climbTech.js handFrame), within the wrist's range. */
  turnHand(s, HD, limits = true) {
    this.orientBone(this.bones['hand' + s], HD.palm.clone().multiplyScalar(s === 'L' ? -1 : 1), HD.fingers.clone().negate());
    if (limits) limitEnd(this.bones, s, 'arm');
  }
  /**
   * (a climber's) His arm onto its hold with the hand's grip point (HAND_GRIP: the fist's middle, palm and fingers) on T,
   * not the wrist: the wrist aimed at T less the grip's offset as the hand is turned to it (HD), bent within its range,
   * the hand turned, the wrist's aim put right by what is left over (the wrist's range may turn the hand), a few rounds
   * (WP-CLIMB4).
   */
  gripOn(s, T, elb, HD, wall) {
    const B = this.bones, hand = B['hand' + s];
    const T0 = T.clone().sub(gripOffset(s, HD, hand.getWorldScale(_ikB).x));
    const g = new THREE.Vector3();
    let pole = elb;
    const put = (to) => {
      hingeIK(B, s, 'arm', to, pole, { wall });
      this.turnHand(s, HD, true);
      g.copy(HAND_GRIP[s]).applyMatrix4(hand.matrixWorld);
      return g.distanceTo(T);
    };
    // (the wrist's aim moved by what is left over: the wrist's range turns the hand with the forearm, so how the grip
    // moves with the wrist's aim is learnt as it goes (Broyden's: from moving with it one to one))
    const J = new THREE.Matrix3(), Ji = new THREE.Matrix3(), F = new THREE.Vector3(), F0 = new THREE.Vector3(), dx = new THREE.Vector3(), r = new THREE.Vector3();
    const solve = (rounds) => {
      const Tw = T0.clone(), best = T0.clone();
      let bm = Infinity;
      J.identity();
      for (let i = 0; i < rounds; i++) {
        const m = put(Tw);
        F.copy(g).sub(T);
        if (m < bm) (bm = m), best.copy(Tw);
        if (m < GRIP_OK) break;
        if (i > 0 && dx.lengthSq() > 1e-12) {
          // (J += (ΔF − J·Δx) Δxᵀ / Δx·Δx)
          r.copy(F).sub(F0).sub(_ikA.copy(dx).applyMatrix3(J));
          const e = J.elements, k = 1 / dx.lengthSq();
          for (let c = 0; c < 3; c++) for (let w = 0; w < 3; w++) e[c * 3 + w] += r.getComponent(w) * dx.getComponent(c) * k;
        }
        if (Math.abs(J.determinant()) < 1e-3) J.identity();
        dx.copy(F).applyMatrix3(Ji.copy(J).invert()).negate();
        if (dx.length() > GRIP_STEP) dx.setLength(GRIP_STEP);
        F0.copy(F);
        Tw.add(dx);
        // (the wrist never behind the face)
        const dep = wall ? Tw.clone().sub(wall.p).dot(wall.n) : 0;
        if (dep < 0) dx.addScaledVector(wall.n, -dep), Tw.addScaledVector(wall.n, -dep);
      }
      return { m: bm, Tw: best, pole };
    };
    let best = solve(GRIP_ROUNDS);
    // (no aim of the wrist puts it there with the elbow where the pose has it (the wrist's range): the elbow swung round
    // the line from the shoulder to the hold, the least swing that does)
    if (best.m > GRIP_OK) {
      const S = B['upperArm' + s].getWorldPosition(new THREE.Vector3()), ax = T.clone().sub(S).normalize();
      for (const a of GRIP_SWING) {
        pole = elb.clone().applyAxisAngle(ax, a);
        const t = solve(GRIP_ROUNDS);
        if (t.m + GRIP_SWING_COST * Math.abs(a) < best.m + GRIP_SWING_COST * Math.abs(best.a ?? 0) - 1e-4) (best = t), (best.a = a);
      }
    }
    pole = best.pole;
    // (still short (his arm straight, or the grip's offset turned off its line by the wrist's range): his shoulder drawn
    // out towards the hold (the shoulder blade: up, forward, round), at most joint.shoulderReach, a round or two)
    const max = jointLimits().shoulderReach;
    if (best.m > GRIP_OK && max > 0) {
      const sh = B['upperArm' + s], S0 = sh.position.clone(), W0 = sh.getWorldPosition(new THREE.Vector3());
      (this.ikShoulder ??= []).push([sh, S0]);
      const d = new THREE.Vector3();
      for (let k = 0; k < 2 && best.m > GRIP_OK; k++) {
        put(best.Tw);
        const d2 = d.clone().add(_ikA.copy(T).sub(g));
        if (d2.length() > max) d2.setLength(max);
        sh.position.copy(sh.parent.worldToLocal(W0.clone().add(d2)));
        sh.updateMatrixWorld(true);
        const t = solve(GRIP_ROUNDS);
        if (t.m < best.m - 1e-4) (best = t), d.copy(d2);
        else break;
      }
      sh.position.copy(sh.parent.worldToLocal(W0.clone().add(d)));
      sh.updateMatrixWorld(true);
    }
    put(best.Tw);
  }
  /**
   * A bone turned in the world so its local +x lies along x and its +y along y (world directions,
   * made square; z from them), as it was put back at the start of the next update (keepBone).
   */
  orientBone(b, x, y) {
    this.keepBone(b);
    const X = x.clone().normalize();
    const Y = y.clone().addScaledVector(X, -y.dot(X)).normalize();
    if (Y.lengthSq() < 1e-6) return;
    const Z = X.clone().cross(Y);
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
    const pq = b.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
    b.quaternion.copy(pq.multiply(q));
    b.updateMatrixWorld(true);
  }
  /** A bone's turn as it is now put back at the start of the next update (with fitParkour's: pkBent), whatever is laid over it meanwhile. */
  keepBone(b) {
    const L = (this.pkBent ??= []);
    if (!L.some((e) => e[0] === b)) L.push([b, b.quaternion.clone()]);
  }
  /**
   * (applyIKPose's) The feet on a sloping floor (P.ground { p, n }: a world point of it and its world
   * normal: a heeling, pitching deck, render/frigateCrew.js): each foot the pose has no point for is
   * put as far over the floor where it is as the clip has it over his own level floor (through his
   * root), the hips moved down (undone next frame) by as much as the lower foot needs (up to 25 cm),
   * so both reach; its sole turned to the floor while it is down on it. → { T: { L, R } targets (world),
   * Q: { L, R } { clip (its world rotation as the clip has it), n (floor turn, weighed) } }, or null.
   */
  groundFeet(P) {
    const B = this.bones, g = this.group;
    const n = P.ground.n.clone().normalize(), p0 = P.ground.p;
    if (n.y < 0.3) return null;
    const floorY = (x, z) => p0.y - (n.x * (x - p0.x) + n.z * (z - p0.z)) / n.y;
    const root = g.getWorldPosition(new THREE.Vector3());
    const T = {}, Q = {};
    let need = Infinity;
    for (const s of ['L', 'R']) {
      if (P.feet?.[s]) continue;
      const f = B['foot' + s].getWorldPosition(new THREE.Vector3());
      const dy = floorY(f.x, f.z) - root.y;
      T[s] = f.add(_ikA.set(0, dy, 0));
      need = Math.min(need, dy);
      // (how far up the clip has it: the sole turned to the floor near it, not in a stride's swing)
      const h = T[s].y - floorY(T[s].x, T[s].z);
      const k = 1 - Math.min(1, Math.max(0, (h - 0.14) / 0.12));
      const turn = new THREE.Quaternion().setFromUnitVectors(_ikB.set(0, 1, 0), n);
      Q[s] = { clip: B['foot' + s].getWorldQuaternion(new THREE.Quaternion()), n: new THREE.Quaternion().slerp(turn, k) };
    }
    if (!Number.isFinite(need)) return null;
    const dh = Math.max(-0.25, Math.min(0.1, need));
    if (Math.abs(dh) > 1e-4) {
      this.ikHips ??= B.hips.position.clone();
      B.hips.position.copy(B.hips.parent.worldToLocal(B.hips.getWorldPosition(new THREE.Vector3()).add(_ikA.set(0, dh, 0))));
      B.hips.updateMatrixWorld(true);
    }
    return { T, Q };
  }
  /**
   * (applyIKPose's) His spine and chest bent (undone next frame) until each hand's world target T.L /
   * T.R is within his arm's reach of its shoulder (REACH_K of the arm's length): a few steps, each
   * turning the torso about the axis that brings the shoulders towards the farthest hand's target.
   * As an enduro rider's attack position: most of it at the hips (the pelvis tipped forward about his
   * hip joints, the back kept nearly straight: REACH_SHARE), and his head kept up, looking ahead.
   */
  reachFor(T) {
    const B = this.bones;
    const arm = (s) => B['upperArm' + s].getWorldPosition(_ikA).distanceTo(B['foreArm' + s].getWorldPosition(_ikB)) + B['foreArm' + s].getWorldPosition(_ikA).distanceTo(B['hand' + s].getWorldPosition(_ikB));
    const reach = { L: REACH_K * arm('L'), R: REACH_K * arm('R') };
    // (a bone turned by a world rotation about axis; the hips about his hip joints' middle, which stays put)
    const turn = (b, axis, a) => {
      const pq = b.parent.getWorldQuaternion(new THREE.Quaternion());
      const ql = pq.clone().invert().multiply(new THREE.Quaternion().setFromAxisAngle(axis, a)).multiply(pq);
      b.quaternion.premultiply(ql);
      this.bent.push([b, ql.invert()]);
      b.updateMatrixWorld(true);
    };
    const hinge = (axis, a) => {
      const mid = B.thighL.getWorldPosition(new THREE.Vector3()).add(B.thighR.getWorldPosition(new THREE.Vector3())).multiplyScalar(0.5);
      turn(B.hips, axis, a);
      const now = B.thighL.getWorldPosition(new THREE.Vector3()).add(B.thighR.getWorldPosition(new THREE.Vector3())).multiplyScalar(0.5);
      this.ikHips ??= B.hips.position.clone();
      B.hips.position.copy(B.hips.parent.worldToLocal(B.hips.getWorldPosition(_ikA).add(mid.sub(now))));
      B.hips.updateMatrixWorld(true);
    };
    let bent = false;
    for (let it = 0; it < 6; it++) {
      let worst = 0, side = null;
      for (const s of ['L', 'R']) {
        if (!T?.[s]) continue;
        const ex = B['upperArm' + s].getWorldPosition(_ikA).distanceTo(T[s]) - reach[s];
        if (ex > worst) (worst = ex), (side = s);
      }
      if (worst < 0.004) break;
      const piv = B.thighL.getWorldPosition(new THREE.Vector3()).add(B.thighR.getWorldPosition(new THREE.Vector3())).multiplyScalar(0.5);
      const sh = B['upperArm' + side].getWorldPosition(new THREE.Vector3()).sub(piv);
      const to = T[side].clone().sub(piv);
      const axis = new THREE.Vector3().crossVectors(sh, to);
      if (axis.lengthSq() < 1e-8) break;
      axis.normalize();
      const ang = Math.min(0.5, (1.1 * worst) / Math.max(0.3, sh.length()));
      hinge(axis, ang * REACH_SHARE.hips);
      turn(B.spine, axis, ang * REACH_SHARE.spine);
      turn(B.chest, axis, ang * REACH_SHARE.chest);
      bent = true;
    }
    if (!bent) return;
    // his head up: the neck and head turned back until his head stands no more than HEAD_UP from upright
    const up = new THREE.Vector3(0, 1, 0);
    const nk = B.neck.getWorldPosition(new THREE.Vector3());
    const dir = B.head.getWorldPosition(new THREE.Vector3()).sub(nk);
    const tilt = dir.angleTo(up);
    if (tilt <= HEAD_UP) return;
    const axis = new THREE.Vector3().crossVectors(dir, up);
    if (axis.lengthSq() < 1e-8) return;
    axis.normalize();
    turn(B.neck, axis, tilt - HEAD_UP);
    turn(B.head, axis, (tilt - HEAD_UP) * 0.25);
  }
  /**
   * The rope: rappelling, from its anchor (ropeTop: a world point, set by whoever drives the
   * figure; else high on the wall) through the guide hand, the harness and the brake hand, down
   * (to ropeTail, or 40 m); fast-roping, from the anchor through both hands and between the boots.
   */
  updateRope(fast = false) {
    const g = this.group;
    g.updateMatrixWorld(true);
    const loc = (bone, v) => g.worldToLocal(bone.localToWorld(v.clone()));
    const guide = loc(this.bones.handL, ROPE_L), brake = loc(this.bones.handR, K_G0);
    const mid = fast ? loc(this.bones.footL, new THREE.Vector3()).lerp(loc(this.bones.footR, new THREE.Vector3()), 0.5) : loc(this.bones.hips, ROPE_H);
    const top = this.ropeTop ? g.worldToLocal(V3(this.ropeTop)) : new THREE.Vector3(guide.x, guide.y + 40, fast ? ROPE_FRONT : RAPPEL.wall);
    const tail = this.ropeTail ? g.worldToLocal(V3(this.ropeTail)) : (fast ? mid : brake).clone().add(new THREE.Vector3(0, -40, 0));
    const pts = [top, guide, fast ? brake : mid, fast ? mid : brake, tail];
    this.rope.children.forEach((m, i) => {
      const d = pts[i + 1].clone().sub(pts[i]);
      m.position.copy(pts[i]).addScaledVector(d, 0.5);
      m.scale.set(1, Math.max(1e-3, d.length()), 1);
      m.quaternion.setFromUnitVectors(UP, d.normalize());
    });
  }
  /** The flame gun: a stream of burning fuel from the nozzle while he fires standing. */
  updateFlame(dt) {
    const firing = this.weapon === 'torch' && this.armed && this.shown === 'flame' && !this.parts.torch.userData.pivot;
    this.flaming = firing;
    const scene = this.group.parent;
    if (!scene) return;
    const pool = this.flames;
    if (firing) {
      const p = this.A.nozzle.clone();
      this.bones.weapon.localToWorld(p);
      const q = new THREE.Quaternion();
      this.bones.weapon.getWorldQuaternion(q);
      const dir = V3(P.R.x).applyQuaternion(q);
      this.nozzleWorld = p;
      this.flameDir = dir;
      for (let k = 0; k < 3; k++) {
        let s = pool.find((x) => !x.visible);
        if (!s && pool.length < 90) {
          s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.A.flashTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
          pool.push(s);
          scene.add(s);
        }
        if (!s) break;
        s.visible = true;
        s.position.copy(p);
        s.userData.v = dir.clone().multiplyScalar(10 + Math.random() * 3).add(new THREE.Vector3((Math.random() - 0.5) * 1.2, (Math.random() - 0.3) * 1.2, (Math.random() - 0.5) * 1.2));
        s.userData.age = 0;
      }
    }
    for (const s of pool) {
      if (!s.visible) continue;
      s.userData.age += dt;
      const a = s.userData.age;
      if (a > 0.55) {
        s.visible = false;
        continue;
      }
      s.userData.v.y -= 6 * dt;
      s.userData.v.multiplyScalar(1 - 2.2 * dt);
      s.userData.v.y += 3.5 * dt;
      s.position.addScaledVector(s.userData.v, dt);
      s.scale.setScalar(0.12 + a * 2.2);
      s.material.color.setHSL(0.09 - a * 0.12, 1, 0.6 - a * 0.6);
      s.material.opacity = 1 - a / 0.55;
    }
  }
  /**
   * His gas mask on (sim/gas.js m.maskOn): the 📦 library's kit/headgear/gas-mask (FEAT-198: its rubber facepiece over
   * his eyes, nose and mouth, two lenses, a filter canister on the left cheek, the head harness, once made here) at his
   * face's attach point; made the first time it is worn (none on a man who never wears one), filled when its file is
   * read (operator/kitGear.js pointObject).
   */
  setMask(on) {
    if (on && !this.gasMask && this.headFrame) this.gasMask = pointObject(this, 'kit/headgear/gas-mask', 'face');
    if (this.gasMask) this.gasMask.visible = !!on;
  }
  /** Gear the squad wears: thermal monocular down, weapon light on, a rope coil on the pack (rope: undefined leaves it as it is). */
  setGear({ thermal = false, light = false, rope, mask = false } = {}) {
    this.thermal.visible = thermal;
    if (rope !== undefined) this.setCoil(rope);
    if (mask || this.gasMask) this.setMask(mask);
    if (light === this.lightOn) return;
    this.lightOn = light;
    // (the light itself: render/flashlights.js lights the nearest few from lightSource(); each
    // figure has only the lens's glow and a faint beam in the air)
    if (light && !this.lampGlow) {
      const glow = (this.lampGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.A.flashTex, color: '#fff2c8', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })));
      glow.position.copy(rl2w(0.76, 0.045, 0.052));
      glow.scale.setScalar(0.09);
      this.bones.weapon.add(glow);
      this.lampBeam = makeBeam();
      this.group.add(this.lampBeam);
    }
    if (this.lampGlow) this.lampGlow.visible = this.lampBeam.visible = light;
    if (this.lampGlow) this.lampGlow.position.copy(rl2w(this.lampX(), 0.045, 0.052));
  }
  /** The rope coil strapped on the back of his pack (made the first time he carries one; gone once he has lowered it). */
  setCoil(on) {
    if (!on && !this.coil) return;
    if (!this.coil) {
      const g = (this.coil = new THREE.Group());
      g.name = 'ropeCoil';
      for (const geo of this.A.coil) {
        const m = new THREE.Mesh(geo, this.A.coilMat);
        m.castShadow = true;
        g.add(m);
      }
      g.add(new THREE.Mesh(this.A.coilStrap, this.A.black));
      // (on the pack: it goes where the pack goes, dropped with it)
      this.parts.pack.add(g);
    }
    this.coil.visible = !!on;
  }
  /**
   * Draw a loadout (ai/loadout.js kit; fields left out: a rifleman's): the backpack (none, an
   * assault pack, a bigger rucksack with a bedroll), the helmet and night vision on it, the radio
   * (the pack's antenna; a manpack radio and its long whip), the armour (none, the plate carrier,
   * heavy: shoulder pads too), the sidearm (the carbine across the back, a holster on the hip, none),
   * frag and smoke grenades on the carrier, the flash-bang on the belt, the medical kit (an IFAK on
   * the belt, the medic's bag), water, the hand torch, the knife, a rope coil, a breaching bar, and the
   * primary (setPrimary; the flame gun and bare hands are a loadout of their own, the figure is made
   * with them: needsRebuild says so). Simple meshes, made the first time. Returns the flags shown.
   */
  /**
   * What he is deployed as or dressed in (ai/archetypes.js outfit; a crew's, a feast's, a crowd's): the outfit's
   * library entry (public/library/objects/kit/outfits/<id>, people/kit/outfits.js outfitDress, WP-KITS: none built here
   * any more): its cloth garments by patterns on his bare body (his looks' own clothes win: wearOutfitCloth), the kit's
   * objects it names (a helm, armour, a staff: under his own kit's gear, operator/kitGear.js wearKitGear), the drill's
   * shield and pike (makeDrillProps); the uniform recoloured on his far meshes (the shader's uCloth) and the period
   * garments painted there (garment.js garmentOf); the soldier's carrier, helmet and pack off. 'soldier' (or none): as
   * he was.
   */
  setOutfit(o = null) {
    const id = o?.id ?? 'soldier';
    const wasOwn = this.ownOutfit;
    const u = this.mat?.userData?.uCloth;
    // (its own cloth kept: his side's colour, when he has none, gives this back)
    this.outfitCloth = o?.cloth ? [...o.cloth, o.mix ?? 1] : [0.5, 0.5, 0.5, 0];
    if (u) u.value = this.looks?.teamAmount > 0 ? u.value : this.outfitCloth.slice();
    // (what it wears, by its file; the soldier as he was)
    const D = id === 'soldier' ? { cloth: null, gear: null, props: null } : outfitDress(o);
    this.outfitDressed = D;
    const P = (this.outfitParts ??= {});
    if (D.props && !P[id]) P[id] = this.makeDrillProps(id, o ?? {});
    for (const [k, list] of Object.entries(P)) for (const m of list) m.visible = k === id;
    this.outfit = id;
    this.outfitKey = id;
    this.wearOutfitCloth();
    // the clothes painted on the body far off (garment.js): a period outfit's shirt, waistcoat, coat, breeches, stockings, shoes
    this.setGarment(garmentOf(id, o ?? {}));
    // (no piece of the soldier's kit hidden here any more, FEAT-274 WP-REBASE stage 2: every kit worn under an outfit of
    // its own is the blank person's (the archetypes', the crews', the civilians', the police's), and his kit is drawn as it
    // says by setLoadout, which knows his outfit (ownOutfit: the outfit's own pieces for his helmet, armour and pack, his
    // IFAK and water carried in it, no soldier's webbing; a kit that still starts from the soldier's, an old save's, worn
    // as the blank person's: asPerson). So when he goes into an outfit of his own or back into the soldier's, his kit is
    // put on again; a figure given no kit yet (dressed by an outfit alone: the faces page, a fresh one) wears the blank
    // person's with what he holds)
    if (!this.guns) {
      // (a figure without its weapon rig, a bare skeleton (the tests' stand-ins, made without the constructor): no kit was
      // drawn on it to put on again; under any outfit of his own the soldier's pieces it has go)
      if (this.ownOutfit) {
        for (const k of ['helmet', 'pack']) if (this.parts?.[k]) this.parts[k].visible = false;
        this.setArmour?.(false);
      }
    } else if (wasOwn !== this.ownOutfit) {
      if (this.kitGivenNow !== undefined) this.setLoadout(this.kitGivenNow);
      else if (this.ownOutfit) this.setLoadout({ base: 'person', primary: this.loadout === 'unarmed' ? 'none' : this.loadout === 'torch' ? 'flamer' : KIT_PRIMARY[this.loadout] ? this.loadout : 'rifle' }, { fresh: true });
    }
    // (a phalangite's sarissa is his outfit's: none in his fist as well)
    if (id === 'phalangite' && this.sword?.userData.kind === 'pike') (this.sword.parent?.remove(this.sword), (this.sword = null));
    // the kit's objects the outfit names, under his own kit's gear (what his kit has of its own wins: his hat over its helm)
    if (D.gear || this.outfitGearOn) wearKitGear(this, withOutfitGear(this.kitOwn ?? {}, D.gear));
    this.outfitGearOn = !!D.gear;
    // (what the Agent tab's kit has of its own hides the outfit's: its shield over the drill's, operator/kitGear.js)
    kitCover(this, true);
    return id;
  }
  /**
   * His outfit's cloth garments on his bare body (fig.cloth: operator/clothFigure.js), when his looks have no clothes of
   * their own; none: his own (setLooks), or none at all.
   */
  wearOutfitCloth() {
    if (this.looks?.cloth) return;
    const C = this.outfitDressed?.cloth ?? null;
    if (this.outfitClothOn === C) return;
    this.outfitClothOn = C;
    if (!this.skel) return;
    attachCloth(this, C ? { cloth: C } : null, loadAnatAssets);
  }

  /** The garment's uniforms (garment.js garmentOf) on his material. */
  setGarment(G) {
    const U = this.mat?.userData?.garment;
    if (!U) return;
    const map = { uGOn: G.on, uGShirt: G.shirt, uGWaist: G.waist, uGCoat: G.coat, uGFace: G.facing, uGLegs: G.legs, uGStock: G.stock, uGTrim: G.trim, uGSash: G.sash, uGStripe: G.stripe, uGShoe: G.shoe };
    for (const [k, v] of Object.entries(map)) if (U[k]) U[k].value = v.slice();
    // (FEAT-379 stage 2, the lead's shot of stage 1: his outfit's painted clothes are the old clothed meshes'; on the bare body
    // under garments by patterns (operator/clothFigure.js bareOn) they are off, else they painted his bare arms and legs as the
    // outfit's sleeves and breeches under a gym's bare chest. Kept to put back when he is dressed in his old meshes again)
    this.garmentOn = G.on.slice();
    if (this.cloth?.bare && U.uGOn) U.uGOn.value[0] = 0;
  }

  /**
   * The drill's props of an outfit (its file's `props`: a legionary's scutum, a phalangite's aspis and sarissa), set
   * where the stance holds them (setDrillStance): a list, shown and hidden with the outfit. The shield's face painted
   * (the paint of the library), its boss and rim the metal's.
   */
  makeDrillProps(id, o = {}) {
    const out = [];
    const metal = mat('steel', { color: new THREE.Color(...(o.metal ?? [0.6, 0.6, 0.62])), roughness: 0.35, metalness: 0.85 });
    const bronze = mat('steel', { color: new THREE.Color(...(o.metal ?? [0.72, 0.55, 0.3])), roughness: 0.32, metalness: 0.85 });
    const trim = mat('steel', { color: new THREE.Color(...(o.trim ?? [0.7, 0.55, 0.2])), roughness: 0.4, metalness: 0.6 });
    const legion = id === 'legionary';
    const props = {};
    // (the scutum's face painted on its hide: red, the paint's kind of the library)
    const wood = mat('paint', { color: legion ? '#7a1a14' : '#8a6a3a', wear: 0.3 });
    // (named: held props, not kit fitted to his body, operator/kitFit.js, nor measured as kit, test/figureOnePiece.test.js)
    const sh = new THREE.Group();
    sh.name = 'shield';
    if (legion) {
      // the scutum: 1.05 m by 0.66 m, its two edges bent back (its curve), painted, an iron boss, an edging of brass
      const face = new THREE.Mesh(new THREE.BoxGeometry(0.44, 1.05, 0.03), wood);
      sh.add(face);
      for (const x of [-1, 1]) {
        const wing = new THREE.Mesh(new THREE.BoxGeometry(0.13, 1.05, 0.03), wood);
        wing.position.set(x * 0.27, 0, -0.03);
        wing.rotation.y = x * 0.45;
        sh.add(wing);
      }
      const boss = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), metal);
      boss.rotation.x = Math.PI / 2;
      boss.position.z = 0.005;
      sh.add(boss);
      for (const y of [-0.52, 0.52]) {
        const rim = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.025, 0.04), trim);
        rim.position.set(0, y, -0.005);
        sh.add(rim);
      }
    } else {
      // the aspis: round, 0.65 m, hung from his neck, bronze-faced
      const face = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.04, 22), bronze);
      face.rotation.x = Math.PI / 2;
      sh.add(face);
      // and the sarissa: 5.5 m of cornel ash, an iron head, a bronze butt spike
      const pk = new THREE.Group();
      pk.name = 'pike';
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 5.5, 7), mat('wood', { color: '#8a6a44', rough: 0.8 }));
      shaft.position.y = 0.9;
      pk.add(shaft);
      const head = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.3, 4), metal);
      head.position.y = 3.8;
      pk.add(head);
      for (const m of [shaft, head]) m.castShadow = true;
      this.bones.chest.add(pk);
      out.push(pk);
      props.pike = pk;
    }
    for (const m of sh.children) m.castShadow = true;
    this.bones.chest.add(sh);
    out.push(sh);
    props.shield = sh;
    (this.drillProps ??= {})[id] = props;
    this.drillHold = null;
    return out;
  }
  /**
   * The drill's shield and pike where a stance holds them (DRILL_HOLD; sim/formations.js through the
   * renderer: the man's clip): his outfit's props on his chest, moved only when the hold changes.
   */
  setDrillStance(anim) {
    const P = this.drillProps?.[this.outfit];
    if (!P) return;
    const k = drillHoldOf(anim);
    if (k === this.drillHold) return;
    this.drillHold = k;
    const H = DRILL_HOLD[k];
    const chest = REST.chest;
    for (const [part, obj] of Object.entries(P)) {
      const at = H[part] ?? DRILL_HOLD.rest[part];
      if (!at) continue;
      obj.position.set(at[0][0] - chest.x, at[0][1] - chest.y, at[0][2] - chest.z);
      obj.rotation.set(at[1][0], at[1][1], at[1][2]);
    }
  }

  setLoadout(kit = {}, { fresh = false } = {}) {
    // (the kit he was given, put on again as he goes into an outfit of his own or back into the soldier's: setOutfit; not
    // the blank person's that a figure dressed by an outfit alone is given, fresh)
    if (!fresh) this.kitGivenNow = kit;
    // under an outfit of his own a kit that still starts from the soldier's (an old save's: WP-REBASE stage 3) is worn as
    // the blank person's with what he holds (ai/loadout.js asPerson), not hidden piece by piece (FEAT-274 WP-REBASE stage 2)
    const inOutfit = this.ownOutfit;
    const k = fullKit(undefined, inOutfit ? asPerson(kit) : kit);
    const P = (this.loParts ??= {});
    // what his kit starts from (FEAT-274 WP-BLANKBODY, ai/loadout.js KIT_BASES): the blank person's or the soldier's. The
    // soldier's webbing (the thigh holster, the knife in its sheath, the flash-bang and the torch on his belt) is the
    // soldier's: none on a kit that starts from the blank person, as none under another outfit than the soldier's (webbing;
    // a pirate's, a villager's: the soldier's sheath had shown at the pirate's hip)
    this.kitBase = k.base === 'person' ? 'person' : 'soldier';
    const T = (w, bone) => V3(w).sub(REST[bone]);
    // (the kit's pouches, straps and gear from the material library, render/materials.js: shared by every man's)
    const kitMat = (color, o = {}) => mat((o.metalness ?? 0) >= 0.5 ? 'gunmetal' : o.transparent ? 'glass' : 'fabric', { color, roughness: 0.85, ...o });
    const box = (sx, sy, sz, color, at, bone, par = this.bones[bone]) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), kitMat(color));
      m.position.copy(T(at, bone));
      m.castShadow = true;
      par.add(m);
      return m;
    };
    const cross = (m, s) => {
      const red = new THREE.MeshBasicMaterial({ color: '#c8102e' });
      const a = new THREE.Mesh(new THREE.BoxGeometry(s, s / 3, 0.004), red), b = new THREE.Mesh(new THREE.BoxGeometry(s / 3, s, 0.004), red);
      a.position.z = b.position.z = -(m.geometry.parameters.depth / 2 + 0.003);
      m.add(a, b);
      return m;
    };
    const make = (name, fn) => (P[name] ??= fn());
    const show = (name, on, fn) => {
      if (!on && !P[name]) return false;
      make(name, fn).visible = !!on;
      return !!on;
    };
    const flags = {};
    // the primary on the weapon bone (the flame gun and bare hands need a figure made with them)
    const want = KIT_PRIMARY[k.primary]?.rig ?? 'rifle';
    // (FEAT-495, WP-GOWN3: the blank person's kit with nothing in his hands rests calm, OperatorFigure.calmNow)
    this.calmKit = this.kitBase === 'person' && want === 'unarmed' && !KIT_PRIMARY[k.primary]?.sword;
    // a sword (a knight's, a samurai's): in his hands (setSword); the Agent tab's hand weapons too, in the hand chosen
    this.setSword(KIT_PRIMARY[k.primary]?.sword ?? null, { hand: k.gear?.hand, banner: k.gear?.banner });
    this.needsRebuild = (want === 'torch') !== (this.loadout === 'torch') || (want === 'unarmed') !== (this.loadout === 'unarmed');
    if (!this.needsRebuild && want !== 'torch' && want !== 'unarmed') this.setPrimary(want);
    flags.primary = this.needsRebuild ? this.loadout : want;
    // the pack: none, the assault pack, the rucksack (the pack scaled up about its middle, a bedroll on top)
    const pack = this.parts.pack, pm = pack.children[0];
    flags.pack = k.pack !== 'none';
    // (under an outfit of his own its own pieces stand for his helmet, armour and pack: ownOutfit)
    pack.visible = flags.pack && !inOutfit;
    const big = k.pack === 'rucksack';
    const c = T(PACK_C, 'chest');
    const s = big ? [1.2, 1.45, 1.6] : [1, 1, 1];
    pm.scale.set(...s);
    pm.position.set(c.x * (1 - s[0]), c.y * (1 - s[1]) + (big ? 0.03 : 0), c.z * (1 - s[2]) - (big ? 0.02 : 0));
    flags.rucksack = show('bedroll', big, () => {
      // (the pack's 📦 file's Bedroll, in place; else made here)
      if (this.A.bedroll) {
        const m = new THREE.Mesh(this.A.bedroll, kitMat('#4f5a3c'));
        m.castShadow = true;
        pack.add(m);
        return m;
      }
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.42, 12), kitMat('#4f5a3c'));
      m.rotation.z = Math.PI / 2;
      m.position.copy(T([0, 1.6, -0.31], 'chest'));
      pack.add(m);
      return m;
    }) && flags.pack;
    // the radio: the pack's antenna for a handheld set; a manpack: the set on the pack and a long whip
    const ant = pack.children.find((m) => m.geometry === this.A.antenna);
    if (ant) ant.visible = k.radio !== 'none';
    // (the headset off: its boom mic with it, FEAT-204)
    if (this.parts.mic) this.parts.mic.visible = k.radio !== 'none' && k.gear?.headset !== false;
    // his headset's ear cups and his shemagh taken off (kit.gear.headset / scarf false, ai/agentKit.js KIT_ITEMS): his
    // head and body sculpted bare in their place (sculpt.js faceBare, personBare: the seaman's, shared), setBare
    flags.headset = k.gear?.headset !== false;
    flags.scarf = k.gear?.scarf !== false;
    this.setBare(!flags.headset, !flags.scarf);
    flags.antenna = k.radio !== 'none' && flags.pack;
    flags.manpack = show('manpack', k.radio === 'manpack', () => {
      const g = new THREE.Group();
      // (the pack's 📦 file's Manpack radio and Whip antenna, in place; else made here)
      if (this.A.manpack && this.A.whip) {
        const set = new THREE.Mesh(this.A.manpack, kitMat('#3a4030'));
        set.castShadow = true;
        g.add(set, new THREE.Mesh(this.A.whip, this.A.black));
        pack.add(g);
        return g;
      }
      box(0.24, 0.28, 0.09, '#3a4030', [0.0, 1.3, -0.4], 'chest', g);
      const whip = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.006, 1.0, 6), this.A.black);
      whip.position.copy(T([0.11, 1.92, -0.4], 'chest'));
      whip.rotation.z = -0.08;
      g.add(whip);
      pack.add(g);
      return g;
    }) && flags.pack;
    // helmet, night vision on it (flipped up)
    this.parts.helmet.visible = !!k.helmet && !inOutfit;
    flags.helmet = !!k.helmet;
    flags.nvg = show('nvg', k.nvg && k.helmet && !inOutfit, () => {
      const g = new THREE.Group();
      const mount = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.04, 0.02), this.A.black);
      mount.position.set(0, 0.105, 0.115);
      g.add(mount);
      for (const x of [-0.03, 0.03]) {
        const t = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.019, 0.075, 12), this.A.black);
        t.rotation.x = Math.PI / 2 - 0.5;
        t.position.set(x, 0.12, 0.15);
        g.add(t);
      }
      this.headFrame.add(g);
      return g;
    });
    // the headset camera (ai/intel.js): a small box on the left ear cup, its lens forward, a cable down
    flags.headcam = show('headcam', !!k.headcam, () => {
      const g = new THREE.Group();
      const cam = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.026, 0.045), this.A.black);
      cam.position.set(0.112, 0.0, 0.035);
      g.add(cam);
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.012, 10), kitMat('#20303a'));
      lens.rotation.x = Math.PI / 2;
      lens.position.set(0.112, 0.0, 0.062);
      g.add(lens);
      const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.0025, 0.14, 6), this.A.black);
      cable.position.set(0.105, -0.08, 0.0);
      cable.rotation.z = 0.15;
      g.add(cable);
      this.headFrame.add(g);
      return g;
    });
    // armour: none, the carrier (soft or plates), heavy (shoulder pads on the upper arms)
    this.setArmour(k.armour !== 'none' && !inOutfit);
    flags.armour = k.armour;
    const pads = make('shoulders', () =>
      ['L', 'R'].map((side) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.13, 0.14), kitMat('#4a4f3e'));
        m.position.set(0, -0.06, 0);
        m.castShadow = true;
        this.bones['upperArm' + side].add(m);
        return m;
      }),
    );
    for (const m of pads) m.visible = k.armour === 'heavy' && !inOutfit;
    flags.shoulders = k.armour === 'heavy';
    // the sidearm: the carbine across his back, a pistol in a holster on the right hip, or none
    this.setSidearm(k.sidearm);
    this.parts.secondary.visible = k.sidearm === 'carbine';
    flags.sidearm = k.sidearm;
    // (the holster on the right thigh, where the pistol goes: HIP_SLOT)
    flags.holster = show('holster', k.sidearm === 'pistol' && this.kitBase !== 'person', () => box(0.05, 0.17, 0.11, '#1d1f1c', [-0.235, 0.9, 0.0], 'hips'));
    // his own pistol and its holster (a kit from the blank person, WP-REBASE: the pirate's flintlock in a leather holster on
    // his belt; ai/agentKit.js PISTOLS, HOLSTERS): the pistol's look its library object in the pistol's frame, the holster
    // where the pistol rides at his hip (holstered: the sidearm's place), in the same frame
    const own = this.kitBase === 'person' && k.sidearm === 'pistol';
    this.setPistolLook(own ? PISTOLS[k.gear?.pistol]?.object ?? null : null);
    const hId = own ? HOLSTERS[k.gear?.holster]?.object ?? null : null;
    if (P.ownHolster && P.ownHolster.userData.object !== hId) (P.ownHolster.parent?.remove(P.ownHolster), delete P.ownHolster);
    flags.ownHolster = show('ownHolster', !!hId, () => {
      const g = new THREE.Group();
      g.name = 'ownHolster';
      g.userData.object = hId;
      const H = holstered();
      g.position.copy(H.p);
      g.quaternion.copy(H.q);
      const m = kitObjectModel(hId);
      m.quaternion.setFromRotationMatrix(RL_BASIS);
      g.add(m);
      this.bones.hips.add(g);
      return g;
    });
    // grenades: frags (up to 4 shown) and smokes (up to 2) on the carrier; the flash-bang on the belt
    const frags = Math.min(4, k.frag ?? 0), smokes = Math.min(2, k.smoke ?? 0);
    make('frags', () => {
      const g = new THREE.Group();
      for (let i = 0; i < 4; i++) {
        const m = new THREE.Mesh(this.A.grenade ?? new THREE.SphereGeometry(0.028, 10, 8), this.A.grenadeMat ?? this.A.black);
        m.position.copy(T([-0.16 + 0.055 * i, 1.12, 0.165], 'chest'));
        g.add(m);
      }
      this.bones.chest.add(g);
      return g;
    }).children.forEach((m, i) => (m.visible = i < frags));
    make('smokes', () => {
      const g = new THREE.Group();
      for (let i = 0; i < 2; i++) {
        const m = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.1, 10), kitMat('#7d8270'));
        m.position.copy(T([0.1 + 0.05 * i, 1.12, 0.165], 'chest'));
        g.add(m);
      }
      this.bones.chest.add(g);
      return g;
    }).children.forEach((m, i) => (m.visible = i < smokes));
    flags.frags = frags;
    flags.smokes = smokes;
    flags.flash = (k.flash ?? 0) > 0;
    this.flashBelt.visible = flags.flash && this.webbing;
    // medical: an IFAK at the back of the belt; the medic's bag on the left hip (a red cross on each)
    // (under an outfit of his own his IFAK and water are carried in it, not in the soldier's pouches on a robe: ownOutfit)
    flags.ifak = show('ifak', k.medkit === 'ifak' && !inOutfit, () => cross(box(0.15, 0.1, 0.06, '#566048', [0, 0.97, -0.165], 'hips'), 0.04));
    flags.medbag = show('medbag', k.medkit === 'bag', () => {
      const m = box(0.12, 0.24, 0.26, '#566048', [-0.25, 0.9, -0.03], 'hips');
      m.rotation.y = Math.PI / 2;
      return cross(m, 0.08);
    });
    // water, the hand torch, the knife, the rope coil, a breaching bar on the pack
    flags.water = show('canteen', (k.water ?? 0) > 0 && !inOutfit, () => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.17, 12), kitMat('#3f4733'));
      m.position.copy(T([-0.17, 0.95, -0.13], 'hips'));
      this.bones.hips.add(m);
      return m;
    });
    if (this.torchBelt) this.torchBelt.visible = !!k.torch && this.webbing;
    // (PLAN3 ET: a civilian's belt had the soldier's torch on it, holdTorch shows it by hasTorch; back again with his kit's
    // torch, after an outfit's blank person's kit without one: WP-REBASE stage 2)
    this.hasTorch = !!k.torch;
    flags.torch = !!k.torch;
    if (this.parts.knife && this.parts.knife.parent === this.bones.thighR) this.parts.knife.visible = !!k.knife && this.webbing;
    flags.knife = !!k.knife;
    // (its sheath and webbing on his right thigh with it: none without a knife, FEAT-274 WP-BLANKBODY; the empty sheath had
    // stayed on a pirate, a villager, every kit without a knife: setLoadout never took it off)
    if (this.sheath) this.sheath.visible = flags.knife && this.webbing;
    if (this.A.coil) this.setCoil(!!k.rope);
    flags.rope = !!k.rope;
    flags.breach = show('halligan', k.breach, () => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.75, 0.025), kitMat('#2b2d2f', { roughness: 0.4, metalness: 0.7 }));
      m.position.copy(T([0.14, 1.25, -0.42], 'chest'));
      m.rotation.z = 0.35;
      pack.add(m);
      return m;
    }) && flags.pack;
    flags.drone = !!k.drone && flags.pack;
    // diving kit (ai/dive.js), drawn when worn (packed, it is inside the pack): the mask over the
    // eyes, fins on the boots, the rebreather on the chest, the scuba tank on the back, lead on the
    // belt, the dry bag; the pack towed in it (or left at the edge) is off his back
    const dw = !!k.diveWorn;
    const breather = k.breather ?? 'none';
    flags.diveMask = show('diveMask', dw && (k.fins || breather !== 'none'), () => {
      const g = new THREE.Group();
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.075, 0.03), kitMat('#1b2a33', { roughness: 0.15, metalness: 0.3, transparent: true, opacity: 0.85 }));
      visor.position.set(0, 0.06, 0.115);
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.09, 0.03), this.A.black);
      skirt.position.set(0, 0.06, 0.1);
      const strap = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.008, 6, 20), this.A.black);
      strap.rotation.x = Math.PI / 2;
      strap.position.set(0, 0.06, 0.0);
      g.add(skirt, visor, strap);
      this.headFrame.add(g);
      return g;
    });
    const fin = (side) => () => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.015, 0.5), kitMat('#202422'));
      m.position.copy(T([side === 'L' ? 0.125 : -0.125, 0.03, 0.3], 'foot' + side));
      m.castShadow = true;
      this.bones['foot' + side].add(m);
      return m;
    };
    flags.fins = show('finL', dw && k.fins, fin('L'));
    show('finR', dw && k.fins, fin('R'));
    flags.rebreather = show('rebreather', dw && breather === 'rebreather', () => {
      const g = new THREE.Group();
      box(0.3, 0.3, 0.11, '#3b4236', [0, 1.24, 0.25], 'chest', g);
      box(0.12, 0.08, 0.06, '#2a2d2a', [0, 1.4, 0.3], 'chest', g); // the canister's top, the valve
      const hose = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.015, 6, 14, Math.PI), this.A.black);
      hose.position.copy(T([0, 1.47, 0.24], 'chest'));
      hose.rotation.y = Math.PI / 2;
      g.add(hose);
      this.bones.chest.add(g);
      return g;
    });
    flags.scuba = show('scubaTank', dw && breather === 'scuba', () => {
      const g = new THREE.Group();
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.52, 14), kitMat('#b8b9a8', { roughness: 0.45, metalness: 0.5 }));
      tank.position.copy(T([0, 1.2, -0.26], 'chest'));
      tank.castShadow = true;
      const valve = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.07, 8), kitMat('#3a3a3a', { metalness: 0.7 }));
      valve.position.copy(T([0, 1.5, -0.26], 'chest'));
      g.add(tank, valve);
      box(0.3, 0.32, 0.03, '#202422', [0, 1.22, -0.17], 'chest', g); // the harness's back plate
      this.bones.chest.add(g);
      return g;
    });
    flags.weights = show('leadBelt', dw && (k.weights ?? 0) > 0, () => {
      const g = new THREE.Group();
      for (const x of [-0.13, 0.13]) box(0.07, 0.05, 0.04, '#55585c', [x, 1.0, 0.13], 'hips', g);
      this.bones.hips.add(g);
      return g;
    });
    flags.drybag = show('drybag', dw && k.drybag, () => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.36, 12), kitMat('#5d6a3a'));
      m.rotation.z = Math.PI / 2;
      m.position.copy(T([0, 0.93, -0.19], 'hips'));
      this.bones.hips.add(m);
      return m;
    });
    if (dw && k.pack !== 'none' && breather === 'scuba') {
      // (the tank where the pack was: the pack towed behind in the dry bag)
      pack.visible = false;
      flags.pack = false;
    }
    flags.towed = dw && !!k.drybag && k.pack !== 'none';
    this.kitFlags = flags;
    // what the Agent tab chose beyond the loadout (operator/kitGear.js: armour layers, the cloth over them, a shield,
    // headgear and masks, a second weapon, a scabbard, tools, a wand, accessories, footwear, a crutch)
    // (the kit's objects his outfit names under his own: people/kit/outfits.js withOutfitGear)
    this.kitOwn = k;
    wearKitGear(this, withOutfitGear(k, this.outfitDressed?.gear ?? null));
    // (his helmet as his kit has it once more: the gear taken off may have put back what it found when it was worn, the
    // riot police's helmet (kitGear helmetForced) a moment ago; a helmet his gear wears as its own stays: WP-REBASE stage 2)
    this.parts.helmet.visible = this.kitGear?.helmetForced ? true : !!k.helmet && !inOutfit;
    return flags;
  }
  /** Where the weapon light sits along the weapon in his hands (rifle-local x). */
  lampX() {
    const pk = this.weapon === 'secondary' ? (this.sidearm === 'pistol' ? 'pistol' : 'carbine') : this.primaryKind;
    return gunAlong(pk, 'lamp');
  }
  /**
   * The hand torch (ai/flashlight.js): out (in the left hand) and on; grip with a pistol: 'harries'
   * (the wrists back to back under the gun) or 'fbi' (out to the side, high). The drawTorch and
   * stowTorch clips take it from and put it back in the pouch on the belt; in between the left arm
   * holds it by its own inverse kinematics over whatever clip plays (holdTorch), pointing it
   * where he looks or aims.
   */
  setTorch(out, on = false, grip = this.torchGrip) {
    this.torchOut = !!out;
    this.torchOn = !!out && !!on;
    this.torchGrip = grip === 'fbi' ? 'fbi' : 'harries';
    return this;
  }
  /** The torch drawn or put away (plays the clip; the hand takes it at the pouch). */
  drawTorch(out = true) {
    this.play(out ? 'drawTorch' : 'stowTorch', { restart: true, fade: 0.12 });
    this.torchOut = out;
    if (!out) this.torchOn = false;
    return this;
  }
  /**
   * The light he shines (world space), for the light pool (render/flashlights.js): { pos, dir, kind:
   * 'weapon' | 'hand' } or null.
   */
  lightSource() {
    if (this.torchLens.visible && this.torchWorld) return { pos: this.torchWorld.clone(), dir: this.torchDirW.clone(), kind: 'hand' };
    if (this.lightOn && this.lampGlow?.visible) {
      const p = rl2w(this.lampX(), 0.045, 0.052);
      this.bones.weapon.localToWorld(p);
      const q = new THREE.Quaternion();
      this.bones.weapon.getWorldQuaternion(q);
      return { pos: p, dir: V3(P.R.x).applyQuaternion(q).normalize(), kind: 'weapon' };
    }
    return null;
  }
  /** Where he looks (world, unit): at the aim point, else ahead, pitched as he looks. */
  lookDir() {
    const g = this.group;
    const p = new THREE.Vector3();
    g.getWorldPosition(p);
    if (this.aimAt) {
      const d = this.aimAt.clone().add(new THREE.Vector3(0, AIM_H, 0)).sub(p.add(new THREE.Vector3(0, 1.45, 0)));
      if (d.lengthSq() > 0.25) return d.normalize();
    }
    const y = g.rotation.y + this.twist * 0.5, c = Math.cos(this.pitch);
    return new THREE.Vector3(Math.sin(y) * c, Math.sin(this.pitch) - 0.05, Math.cos(y) * c).normalize();
  }
  /**
   * The torch in his left hand, after the clip has posed him: the left arm reaches for where the
   * torch is held (two bones, by the elbow's pole), the torch along where he looks; with a pistol
   * aimed, under his right wrist (Harries) or out to the side and high (FBI).
   */
  holdTorch() {
    const a = this.current;
    let inHand = this.torchOut;
    const drawing = this.shown === 'drawTorch' || this.shown === 'stowTorch';
    if (a && this.shown === 'drawTorch') inHand = a.time >= TORCH_T.draw * 0.5;
    else if (a && this.shown === 'stowTorch') inHand = a.time < TORCH_T.stow * 0.5;
    this.torchMesh.visible = inHand;
    this.torchBelt.visible = this.hasTorch && !inHand && this.webbing;
    this.torchLens.visible = inHand && this.torchOn && !drawing;
    this.torchBeam.visible = this.torchLens.visible;
    if (!inHand) return;
    const g = this.group, B = this.bones;
    g.updateMatrixWorld(true);
    const dir = this.lookDir();
    const T = new THREE.Vector3();
    if (!drawing) {
      const pistol = this.weapon === 'primary' && this.primaryKind === 'pistol' && !!AIMING[this.shown];
      if (pistol && this.torchGrip === 'harries') {
        // the back of the left wrist against the back of the right, the torch under the gun
        B.handR.getWorldPosition(T);
        T.add(new THREE.Vector3(0, -0.075, 0)).addScaledVector(dir, -0.05);
      } else if (pistol) {
        // FBI: out to the left and high, away from the body
        B.upperArmL.getWorldPosition(T);
        const left = new THREE.Vector3(dir.z, 0, -dir.x).normalize();
        T.addScaledVector(left, 0.22).add(new THREE.Vector3(0, 0.12, 0)).addScaledVector(dir, 0.32);
      } else {
        // in front of the left shoulder, pointing where he looks
        B.chest.localToWorld(T.set(0.17, 0.03, 0.36));
      }
      armIK(B.upperArmL, B.foreArmL, B.handL, T, new THREE.Vector3(1, -0.8, -0.3).transformDirection(g.matrixWorld));
    }
    // the torch in the fist, along where he looks
    const hp = new THREE.Vector3();
    B.handL.localToWorld(hp.set(0.045, -0.06, 0.02));
    this.torchWorld = hp.clone();
    this.torchDirW = drawing ? new THREE.Vector3(0, -1, 0.3).transformDirection(g.matrixWorld) : dir.clone();
    const gi = g.matrixWorld.clone().invert();
    this.torchMesh.position.copy(hp.clone().applyMatrix4(gi));
    const dl = this.torchDirW.clone().transformDirection(gi);
    this.torchMesh.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dl);
    if (this.torchBeam.visible) placeBeam(this.torchBeam, this.torchMesh.position.clone().addScaledVector(dl, 0.14), dl);
  }
  /** The weapon light's beam in the air (group space), after the pose. */
  placeLampBeam() {
    if (!this.lampBeam?.visible) return;
    const src = this.lightSource();
    if (!src || src.kind !== 'weapon') return;
    this.group.updateMatrixWorld(true);
    const gi = this.group.matrixWorld.clone().invert();
    placeBeam(this.lampBeam, src.pos.applyMatrix4(gi), src.dir.transformDirection(gi));
  }
  hitFlash() {
    this.mat.userData.uHit.value = 1;
    // (a blow: what is soft on him shakes)
    this.jigKick();
  }
  /** Muzzle flash for a moment (seconds), for hosts that fire on their own schedule. */
  muzzle(s = 0.06) {
    this.flashUntil = this.clock + s;
  }
  /** Drop a part: it becomes a rigid body in physics (a PhysicsWorld) under scene. */
  detach(name, physics, scene, imp) {
    const obj = this.parts[name];
    if (!obj || obj.userData.pivot) return null;
    this.group.updateMatrixWorld(true);
    if (name === 'rifle') {
      if (this.weapon === 'torch') return null;
      obj.attach(this.parts.mag);
      this.sling.visible = false;
      if (this.weapon === 'primary') this.setArmed(false);
      else if (this.weapon === 'knife' || this.weapon === 'none') this.armed = false; // the rifle off his back
    }
    if (name === 'knife' && this.weapon === 'knife') this.weapon = 'none';
    const box = new THREE.Box3().setFromObject(obj);
    const c = box.getCenter(new THREE.Vector3());
    const pivot = new THREE.Group();
    pivot.position.copy(c);
    scene.add(pivot);
    pivot.updateMatrixWorld();
    pivot.attach(obj);
    pivot.updateMatrixWorld(true);
    const pts = [];
    obj.traverse((m) => {
      if (!m.isMesh || m.geometry === this.A.antenna || this.A.cords.includes(m.geometry)) return;
      m.geometry.computeBoundingBox();
      const bb = m.geometry.boundingBox;
      for (let i = 0; i < 8; i++) {
        const v = new THREE.Vector3(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z).applyMatrix4(m.matrixWorld);
        pts.push(pivot.worldToLocal(v));
      }
    });
    const b = physics.add(pivot, pts);
    const fwd = new THREE.Vector3(Math.sin(this.group.rotation.y), 0, Math.cos(this.group.rotation.y));
    b.v.copy(imp || fwd.multiplyScalar(1.2).add(new THREE.Vector3(0, 1.8, 0)));
    b.w.set((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6);
    obj.userData.pivot = pivot;
    obj.userData.body = b;
    obj.userData.physics = physics;
    return b;
  }
  /** Where a dropped part lies (world), or null. */
  partAt(name) {
    const pv = this.parts[name]?.userData.pivot;
    return pv ? pv.position.clone() : null;
  }
  reequip(names = ['rifle', 'helmet', 'pack']) {
    const pack = this.parts.pack;
    if (names.includes('pack')) {
      for (const o of [pack, this.parts.tanks]) {
        if (!o || !(o.userData.onGround || o.parent === this.bones.bag)) continue;
        this.bones.chest.add(o);
        o.position.set(0, 0, 0);
        o.quaternion.identity();
        o.userData.onGround = false;
      }
      // the flame gun's wand came off with its tanks: into his hands again
      const wand = this.parts.torch;
      if (wand && wand.parent === this.parts.tanks) {
        this.bones.weapon.add(wand);
        wand.position.set(0, 0, 0);
        wand.quaternion.identity();
        if (this.weapon === 'fists' || this.weapon === 'none') this.weapon = 'torch';
      }
    }
    for (const k of names) {
      const obj = this.parts[k], pv = obj.userData.pivot;
      if (!pv) continue;
      this.restParent[k].add(obj);
      obj.position.set(0, 0, 0);
      obj.quaternion.identity();
      obj.scale.set(1, 1, 1);
      if (k === 'knife') {
        obj.position.copy(this.A.knifeSheath.p);
        obj.quaternion.copy(this.A.knifeSheath.q);
      }
      if (k === 'sidePistol') {
        const H = holstered();
        obj.position.copy(H.p);
        obj.quaternion.copy(H.q);
        if (this.weapon === 'secondary') this.weapon = 'fists';
      }
      if (k === 'secondary') {
        obj.position.copy(this.A.slungPos);
        obj.quaternion.copy(this.A.slungQ);
        if (this.weapon === 'secondary') this.weapon = 'fists';
      }
      if (k === 'torch' && (this.weapon === 'fists' || this.weapon === 'none')) this.weapon = 'torch';
      pv.parent?.remove(pv);
      obj.userData.physics.remove(obj.userData.body);
      obj.userData.pivot = obj.userData.body = obj.userData.physics = null;
      if (k === 'rifle') {
        const m = this.parts.mag;
        this.restParent.mag.add(m);
        m.position.set(0, 0, 0);
        m.quaternion.identity();
        m.scale.set(1, 1, 1);
        this.sling.visible = true;
        // the carbine goes back over the shoulder
        const sec = this.parts.secondary;
        if (sec.parent === this.bones.weapon) {
          this.bones.chest.add(sec);
          sec.position.copy(this.A.slungPos);
          sec.quaternion.copy(this.A.slungQ);
        }
        this.weapon = 'primary';
        this.setArmed(true);
      }
    }
    return this;
  }
  /* ------------------------------------------------------------ fat and muscle that jiggle (PLAN3 FH) */
  /**
   * What is soft on him swings against his bones (sim/softBodies.js `jiggle`: the soft body's shape match at its
   * cheapest, one point on a spring a lump): his belly, chest, seat, thighs, upper arms and cheeks (sim/bodyDesign.js
   * `jiggleSpec`: each lump's stiffness, damping and reach from the fat and muscle his body has there: a lean man's
   * barely, a heavy man's much; `this.tense` 0..1 or a strike's clip stiffens them). Each lump's place in the world
   * (its bone's matrix of the last frame drawn) differenced twice gives its acceleration, turned into the bone's
   * frame with the share of gravity's turn it feels; the offsets go to his material (uJig: operator/jiggleShader.js
   * moves the vertices of each region in the one operator program; nothing compiled, no mesh of its own).
   *
   * **The ladder** (render/people.js): the close rung only (`rungAllows.jiggle`: the tier's figureLadder.jiggle, and
   * the rung's budget of figures, closeN; what his clothes by patterns cover swings a quarter as far, their meshes
   * being their own); on any other rung nothing is stepped and the uniform holds age's sag alone
   * (a constant, written once), so the far rungs keep the silhouette his muscle and fat bake gives them and no more.
   * Eight lumps a figure: a few dozen multiplications a frame (JIGGLE_COST).
   */
  jiggleStep(dt) {
    const U = this.mat?.userData.uJig;
    if (!U) return;
    const u = U.value;
    let J = this.jig;
    if (!J) {
      // (his body's lumps: once a body)
      const lumps = jiggleSpec(this.body).map((l) => {
        const bone = this.bones[l.bone];
        const at = l.mid ? REST[l.mid].clone().sub(REST[l.bone]).multiplyScalar(0.5).toArray() : l.at;
        return { ...l, k0: l.k, c0: l.c, bone, at, o: [0, 0, 0], v: [0, 0, 0], p: [0, 0, 0], w: [0, 0, 0], a: [0, 0, 0], has: 0, cover: 1 };
      });
      J = this.jig = { lumps, live: false, rest: false };
    }
    const on = dt > 0 && dt < 0.12 && this.rung === RUNG.CLOSE && this.rungAllows?.jiggle !== false;
    if (!on) {
      if (J.rest) return;
      // (off the close rung: age's sag alone, the springs at rest)
      let any = 0;
      J.lumps.forEach((l, i) => {
        l.o.fill(0), l.v.fill(0), l.a.fill(0), (l.has = 0);
        (u[i * 4] = 0), (u[i * 4 + 1] = -l.sag), (u[i * 4 + 2] = 0);
        if (l.sag > 0) any = 1;
      });
      u[3] = any;
      J.rest = true;
      J.live = false;
      return;
    }
    const t0 = performance.now();
    // (under his clothes by patterns, operator/clothFigure.js: their own meshes do not swing with him, so what they
    // cover swings a quarter as far: nothing of his skin through a shirt or a trouser's leg)
    // (fitted to his bare body they follow it, FEAT-24: operator/clothFigure.js follows; their live cloth close up does not)
    const fol = this.cloth?.on ? this.cloth.follows ?? 0 : 0;
    const ck = this.cloth?.on ? (this.cloth.key ?? '') + '|' + fol : '';
    if (J.coverKey !== ck) {
      J.coverKey = ck;
      let top = false, legs = false;
      for (const g of (ck && this.cloth.cloth?.g) || []) {
        if (g.shell) continue;
        if (JIG_LEGWEAR.test(g.t)) legs = true;
        if (!JIG_NOT_TOP.test(g.t)) top = true;
      }
      const under = fol === 1 ? SOFT_SKIN.follow.underCloth : fol === 'live' ? SOFT_SKIN.follow.underLive : JIG_UNDER_CLOTH;
      for (const l of J.lumps) l.cover = (/^(belly|chest|arm)/.test(l.id) ? top : /^(buttocks|thigh)/.test(l.id) ? legs : false) ? under : 1;
    }
    const tense = Math.max(this.tense ?? 0, MELEE_CLIP[this.shown] ? 0.5 : 0);
    const inv = 1 / dt, A = _jigA;
    for (let i = 0; i < J.lumps.length; i++) {
      const l = J.lumps[i], e = l.bone.matrixWorld.elements, at = l.at;
      const x = e[0] * at[0] + e[4] * at[1] + e[8] * at[2] + e[12], y = e[1] * at[0] + e[5] * at[1] + e[9] * at[2] + e[13], z = e[2] * at[0] + e[6] * at[1] + e[10] * at[2] + e[14];
      let ax = 0, ay = 0, az = 0;
      if (l.has && Math.abs(x - l.p[0]) + Math.abs(y - l.p[1]) + Math.abs(z - l.p[2]) < 1.2) {
        const vx = (x - l.p[0]) * inv, vy = (y - l.p[1]) * inv, vz = (z - l.p[2]) * inv;
        if (l.has > 1) (ax = (vx - l.w[0]) * inv), (ay = (vy - l.w[1]) * inv), (az = (vz - l.w[2]) * inv);
        (l.w[0] = vx), (l.w[1] = vy), (l.w[2] = vz);
        l.has = 2;
      } else l.has = 1; // (the first frame, or he was put somewhere else: no jolt of it)
      (l.p[0] = x), (l.p[1] = y), (l.p[2] = z);
      // (a clip's snap or a frame's hitch is no 10 g: what a body's own moves reach, landing hard; and the jolt reaches
      // the flesh through what it hangs on, over a few hundredths of a second: a keyframe's kink is no hammer blow)
      const am = Math.hypot(ax, ay, az);
      if (am > JIG_A_MAX) (ax *= JIG_A_MAX / am), (ay *= JIG_A_MAX / am), (az *= JIG_A_MAX / am);
      const lp = 1 - Math.exp(-dt / JIG_SOFTEN);
      ax = l.a[0] += (ax - l.a[0]) * lp;
      ay = l.a[1] += (ay - l.a[1]) * lp;
      az = l.a[2] += (az - l.a[2]) * lp;
      // into the bone's frame (its axes' lengths: the figure's scale), with gravity's turn from where it hangs standing
      for (let q = 0; q < 3; q++) {
        const cx = e[q * 4], cy = e[q * 4 + 1], cz = e[q * 4 + 2];
        const s2 = cx * cx + cy * cy + cz * cz || 1, s = Math.sqrt(s2);
        A[q] = (cx * ax + cy * ay + cz * az) / s2 - JIG_GRAVITY * ((-9.81 * cy) / s - (q === 1 ? -9.81 : 0));
      }
      // (a muscle working under load hardens what is over it: operator/figureDetail.js musTense, FEAT-202)
      const tl = Math.max(tense, this.musTense?.[l.id] ?? 0);
      l.k = l.k0 * (1 + 4 * tl);
      l.c = l.c0 * Math.sqrt(1 + 4 * tl);
      const o = jiggle(l, A, dt), cv = l.cover;
      (u[i * 4] = o[0] * cv), (u[i * 4 + 1] = o[1] * cv - l.sag), (u[i * 4 + 2] = o[2] * cv);
    }
    u[3] = 1;
    J.live = true;
    J.rest = false;
    JIGGLE_COST.figures++;
    JIGGLE_COST.ms += performance.now() - t0;
  }
  /**
   * His flesh pressed (FEAT-24; sim/softSkin.js, the numbers src/files/rules/softSkin.json): the tight waistband among his
   * garments by patterns (operator/clothFigure.js band, while they are fitted to his bare body) pressing his belly and
   * hips in, the flesh bulging above and below it, by the soft tissue there; sat on a seat (a clip that sits him,
   * sitsOn), his buttocks and the backs of his thighs flattened, the flesh out at their sides, eased in and out. His
   * material's uPress (operator/jiggleShader.js PRESS_VERT; his garments on him take it too: CLOTH_SOFT_VERT). Every
   * rung (a uniform's 8 numbers; nothing compiled).
   */
  pressStep(dt) {
    const U = this.mat?.userData.uPress;
    if (!U) return;
    const to = sitsOn(this.shown) ? 1 : 0;
    let sit = dt > 0 && dt < 0.5 ? easeTo(this.sitPress ?? to, to, dt) : to;
    if (Math.abs(sit - to) < 1e-3) sit = to;
    this.sitPress = sit;
    // (not while a garment is simulated live close up: its plain mesh would not take the bulge)
    const band = this.cloth?.on && this.cloth.follows === 1 ? this.cloth.band : null;
    pressValues(this.jig?.lumps ?? null, band, sit, U.value);
  }
  /**
   * A blow on him (hitFlash; ai/closeCombat.js's hits through the renderer): what is soft shakes. dir: the way it drives
   * him ([x, y, z], his own frame: +z his front; none: from his front), dv: the speed it gives the lumps (m/s).
   */
  jigKick(dir = null, dv = 1.2) {
    const J = this.jig;
    if (!J?.live) return;
    const d = dir ?? [0, 0.25, -1];
    for (const l of J.lumps) for (let q = 0; q < 3; q++) l.v[q] += d[q] * dv * Math.min(1, l.max / 0.02);
  }
  /**
   * His body (sim/body.js: each bone's length and width; null the average man's). The bones moved
   * to his joints (the hips put where his legs make them: his feet on the ground), and the shared
   * sculpt bound to them through each bone's map in the skeleton's inverses (a bone's length along
   * it, its width across it), so the same meshes, material and shader skin onto any body: nothing
   * re-sculpted, nothing compiled. The clips stay the average man's: each frame (fitPose) his hips
   * drop and his feet step as his legs' length has them, the weapon is where his shoulders are and
   * his hands reach its grips (or swing free with his arms' length). What hangs on his bones (the
   * helmet, the pack, the kit on his belt, his hit zones) moves with them (fitBody); the x-ray and
   * echo on him (showAnatomy) are his own anatomy's.
   */
  setBody(B = null) {
    return this.bodyAt(normalizeBody(B));
  }
  /**
   * (setBody's, setLooks': FEAT-468, WP-PEOPLEREAL) His given body (normalized; kept as bodyGiven) drawn at his looks' age
   * (sim/ageLook.js bodyAtAge: the belly fuller, less muscle, a stoop; the same object while his age's step is the same; a body
   * with its own skin age as it is). this.body is the body drawn (read back and set again, it has its age's skin age: never aged twice).
   */
  bodyAt(G) {
    this.bodyGiven = G ?? null;
    let B = bodyAtAge(this.bodyGiven, this.looks);
    if (!B && !this.body) return this;
    this.body = B;
    // (his body's skin age is his age where it has its own: his eyes' by it, FEAT-460)
    this.applySight();
    const Lo = rigLayout(B);
    const b = this.bones;
    for (const [n, par] of BONES) {
      if (!par || n === 'weapon' || n === 'mag' || n === 'bag' || n === 'drone') continue;
      b[n].position.set(Lo.J[n][0] - Lo.J[par][0], Lo.J[n][1] - Lo.J[par][1], Lo.J[n][2] - Lo.J[par][2]);
    }
    // the bind: a vertex of bone i goes where its map puts it about that bone's joint (v' = J' + M (v − J))
    const inv = this.skel.boneInverses;
    BONES.forEach(([n], i) => {
      const M = Lo.M[n], R = REST[n];
      inv[i].set(M[0], M[1], M[2], -(M[0] * R.x + M[1] * R.y + M[2] * R.z), M[3], M[4], M[5], -(M[3] * R.x + M[4] * R.y + M[5] * R.z), M[6], M[7], M[8], -(M[6] * R.x + M[7] * R.y + M[8] * R.z), 0, 0, 0, 1);
    });
    const J = (n) => V3(Lo.J[n]);
    if (B && !isAverageSkeleton(B)) {
      const L = (this.bodyLo = { kLeg: legK(B), kArm: armK(B), hips: J('hips'), sh: diag3(bf(B, 'shoulders'), bf(B, 'chest'), bf(B, 'torsoW')), legIK: Math.abs(bf(B, 'thigh') - bf(B, 'shin')) > 1e-3, arm: {}, leg: {} });
      for (const s of ['R', 'L']) {
        const U = 'upperArm' + s, F = 'foreArm' + s, H = 'hand' + s;
        const e1 = J(F).sub(J(U)), w1 = J(H).sub(J(F));
        L.arm[s] = { S0: REST[U].clone().sub(REST.chest), e0: REST[F].clone().sub(REST[U]), w0: REST[H].clone().sub(REST[F]), S1: J(U).sub(J('chest')), e1, w1, la: e1.length(), lb: w1.length(), grip: REST[H].clone().sub(REST.weapon) };
        const T = 'thigh' + s, S = 'shin' + s, Ft = 'foot' + s;
        const k1 = J(S).sub(J(T)), a1 = J(Ft).sub(J(S));
        L.leg[s] = { S0: REST[T].clone().sub(REST.hips), e0: REST[S].clone().sub(REST[T]), w0: REST[Ft].clone().sub(REST[S]), S1: J(T).sub(J('hips')), e1: k1, w1: a1, la: k1.length(), lb: a1.length() };
      }
    } else this.bodyLo = null;
    this.fitBody(Lo);
    // (how he carries himself: update lays these over every clip)
    if (this.postBent) {
      for (const [pb, , qi] of this.postBent) pb.quaternion.multiply(qi);
      this.postBent = null;
    }
    this.postQ = B?.posture ? postureBends(B.posture).map(([n, e]) => {
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(e[0], e[1], e[2]));
      return [b[n], q, q.clone().invert()];
    }) : null;
    // (what is soft on him: jiggleStep makes its lumps again for this body)
    this.jig = null;
    // his muscle, fat, skin and brush sculpt (sim/bodyLayers.js, sim/bodySculpt.js): his own bake of the body's meshes
    fleshFigure(this, B);
    // (his face: the woman's head under a woman's body, sim/faceSculpt.js)
    this.applyFace(true);
    // (his clothes draped on his build again)
    if (this.cloth) this.cloth.set(this.cloth.cloth, B);
    if (this.anatomyMode && this.anatomyMode !== 'off') this.showAnatomy(this.anatomyMode);
    return this;
  }
  /** His height (m), feet to crown (sim/body.js stature: his bones' lengths). */
  get stature() {
    return stature(this.body);
  }
  /**
   * What hangs on his bones moved with his body's maps (sim/body.js): each part's place on its bone
   * mapped (the pack out with a broad back, the kit on the belt with his hips, the sheath down his
   * thigh), what is on his head scaled with it (the helmet, the hats, the goggles); his hit zones
   * laid on his bones' new lengths and widths. A part put back by its own code (a knife drawn and
   * sheathed) is taken as it is the next time.
   */
  fitBody(Lo = rigLayout(this.body)) {
    const hk = bf(this.body, 'head');
    const v = _bv[0];
    for (const [n] of BONES) {
      const M = Lo.M[n];
      if (M === I3) continue;
      const bone = this.bones[n];
      for (const c of bone.children) {
        if (c.isBone || c.userData.zone || c.userData.anatomy) continue;
        let f = c.userData.fit0;
        if (!f || f.parent !== bone || !c.position.equals(f.mapped) || (n === 'head' && !c.scale.equals(f.scaled))) f = c.userData.fit0 = { parent: bone, p: c.position.clone(), s: c.scale.clone(), mapped: new THREE.Vector3(), scaled: new THREE.Vector3() };
        m3v(M, f.p, c.position);
        f.mapped.copy(c.position);
        if (n === 'head') c.scale.copy(f.s).multiplyScalar(hk);
        f.scaled.copy(c.scale);
      }
    }
    for (const m of this.zones) {
      const z = m.userData.zone, M = Lo.M[z.bone], R = REST[z.bone];
      const a = m3v(M, v.fromArray(z.a).sub(R), _bv[1]), b = m3v(M, _bv[2].fromArray(z.b).sub(R), _bv[2]);
      const u = _bv[3].copy(b).sub(a).normalize();
      const p = m3v(M, _bv[4].set(1, 0, 0).addScaledVector(u, -u.x).normalize(), _bv[4]);
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(UP, u);
      m.scale.set(z.r * p.length(), a.distanceTo(b) * z.len, z.r * p.length());
    }
    return this;
  }
  /** (update's: his body's fit of the last frame off again, the clip's own hips, weapon and limbs back) */
  unfitPose() {
    const R = this.bodyRaw;
    this.bones.hips.position.copy(R.hips);
    this.bones.weapon.position.copy(R.weapon);
    for (let i = 0; i < R.n; i++) R.bones[i].quaternion.copy(R.q[i]);
    R.n = 0;
    R.on = false;
  }
  /**
   * (update's, after the clip: the average man's pose fitted to his body) The hips' drop with his
   * legs' length (his feet on the ground); the weapon's place with his shoulders; each hand to its
   * grip on the weapon (or, free, where his arm's length takes it the clip's way), each foot where
   * his leg puts it when the thigh and shin are not of one proportion. Bone transforms only, nothing
   * allocated.
   */
  fitPose() {
    const L = this.bodyLo, b = this.bones;
    const R = (this.bodyRaw ??= { hips: new THREE.Vector3(), weapon: new THREE.Vector3(), bones: [], q: Array.from({ length: 12 }, () => new THREE.Quaternion()), n: 0, on: false });
    R.hips.copy(b.hips.position);
    R.weapon.copy(b.weapon.position);
    R.n = 0;
    R.on = true;
    b.hips.position.sub(REST.hips).multiplyScalar(L.kLeg).add(L.hips);
    m3v(L.sh, R.weapon, b.weapon.position);
    const wDelta = _bv[0].copy(b.weapon.position).sub(R.weapon);
    for (const s of ['R', 'L']) {
      const A = L.arm[s];
      const qU = b['upperArm' + s].quaternion, qUF = _bq[0].copy(qU).multiply(b['foreArm' + s].quaternion);
      // the wrist where the clip has it (the average man's arm), and is that on the weapon's grip?
      const Ws = _bv[1].copy(A.e0).applyQuaternion(qU).add(A.S0).add(_bv[2].copy(A.w0).applyQuaternion(qUF));
      const G = _bv[2].copy(A.grip).applyQuaternion(b.weapon.quaternion).add(R.weapon);
      const h = 1 - sm01((Ws.distanceTo(G) - 0.06) / 0.14);
      const T = _bv[3].copy(Ws).sub(A.S0).multiplyScalar(L.kArm).add(A.S1);
      if (h > 0) T.lerp(Ws.add(wDelta), h);
      this.fitLimb(b['upperArm' + s], b['foreArm' + s], b['hand' + s], A, T);
    }
    if (L.legIK) {
      for (const s of ['R', 'L']) {
        const G = L.leg[s];
        const qT = b['thigh' + s].quaternion, qTS = _bq[0].copy(qT).multiply(b['shin' + s].quaternion);
        const As = _bv[1].copy(G.e0).applyQuaternion(qT).add(_bv[2].copy(G.w0).applyQuaternion(qTS));
        const T = _bv[3].copy(As).multiplyScalar(L.kLeg).add(G.S1);
        this.fitLimb(b['thigh' + s], b['shin' + s], b['foot' + s], G, T);
      }
    }
  }
  /** (fitPose's: two bones of his to a target T in their parent's frame, the end bone kept turned as the clip has it) */
  fitLimb(U, F, H, A, T) {
    const qU = U.quaternion, qF = F.quaternion;
    const qUF = _bq[1].copy(qU).multiply(qF);
    const E = _bv[4].copy(A.e1).applyQuaternion(qU).add(A.S1);
    const W = _bv[5].copy(A.w1).applyQuaternion(qUF).add(E);
    if (W.distanceToSquared(T) < 1e-6) return;
    const R = this.bodyRaw;
    for (const x of [U, F, H]) {
      R.bones[R.n] = x;
      R.q[R.n++].copy(x.quaternion);
    }
    const qHc = _bq[2].copy(qUF).multiply(H.quaternion);
    const E1 = ik2(A.S1, T, A.la, A.lb, _bv[6].copy(E).sub(A.S1), _bv[7]);
    const qU1 = _bq[3].setFromUnitVectors(E.sub(A.S1).normalize(), _bv[5].copy(E1).sub(A.S1).normalize()).multiply(qU);
    const qUF1 = _bq[4].copy(qU1).multiply(qF);
    qUF1.premultiply(_bq[5].setFromUnitVectors(_bv[4].copy(A.w1).applyQuaternion(qUF1).normalize(), _bv[5].copy(T).sub(E1).normalize()));
    U.quaternion.copy(qU1);
    F.quaternion.copy(qU1.invert().multiply(qUF1));
    H.quaternion.copy(qUF1.invert().multiply(qHc));
  }
  /**
   * His anatomy drawn on him (render/anatomyVision.js anatomyGroups): 'xray' his bones, 'echo' his
   * vessels and organs, 'off' none. Each segment's on its bone (the limbs' turned from the anatomy's
   * standing axis onto the bone's), so it moves with every clip, his own body's (sim/anatomy.js
   * segmentsOf): what the hit tests meet. Seen through him (the Rig's Body section). Drawn cheap: one
   * skinned mesh a material (2 x-ray, 5 echo; each segment's vertices wholly on its bone), not a mesh
   * a bone, vessel and organ (34 and 67 a man: four men's x-ray and echo fell to 8–17 fps).
   */
  showAnatomy(mode = 'off') {
    this.anatomyMode = mode;
    for (const o of this.anatomyParts ?? []) {
      o.parent?.remove(o);
      o.geometry?.dispose();
    }
    this.anatomyParts = [];
    if (mode !== 'xray' && mode !== 'echo') return this;
    const Lo = rigLayout(this.body);
    const skel = this.skel;
    const meshes = [];
    const at = new Map(); // mesh → [its bone's index, its frame in the bind pose]
    for (const [id, g] of anatomyGroups(mode, this.body)) {
      const bone = this.bones[SEG_BONE[id]];
      const k = bone ? skel.bones.indexOf(bone) : -1;
      if (k < 0) continue;
      // (its frame on the bone, as it hung there: the limbs' turned from the anatomy's standing axis onto the bone's)
      const w = new THREE.Group();
      const q = SEG_AXIS[id];
      const a = id === 'trunk' ? null : V3(segmentOf(this.body, id).a);
      if (q) w.quaternion.copy(q), w.position.copy(a).applyQuaternion(q).negate();
      else if (id.startsWith('foot')) w.position.copy(a).negate();
      else w.position.fromArray(Lo.J[bone.name]).negate();
      w.add(g);
      w.updateMatrixWorld(true);
      // (skinned with the identity bind: a vertex at the bone's bind frame × its place on the bone)
      const bind = skel.boneInverses[k].clone().invert();
      g.traverse((m) => {
        if (!m.isMesh) return;
        meshes.push(m);
        at.set(m, [k, bind.clone().multiply(m.matrixWorld)]);
      });
    }
    const person = this.group.children.find((c) => c.name === 'person') ?? this.group;
    const skin = (geo, m) => {
      const n = geo.attributes.position.count;
      const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
      for (let v = 0; v < n; v++) (si[v * 4] = at.get(m)[0]), (sw[v * 4] = 1);
      geo.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
      geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    };
    for (const { material, geometry } of mergeByMaterial(meshes, (m) => at.get(m)[1], skin)) {
      const sm = new THREE.SkinnedMesh(geometry, material);
      sm.userData.anatomy = true;
      sm.renderOrder = 10;
      sm.frustumCulled = false;
      person.add(sm);
      sm.bind(skel, BIND_I);
      this.anatomyParts.push(sm);
    }
    return this;
  }
  /**
   * His kit in a vision (render/anatomyVision.js dressForVision): in the x-ray and the echo what he wears
   * and carries is drawn see-through, graded by density (plate, a helm, his weapons as metal), not as
   * dark slabs over his bones and vessels; 'off' gives it its own materials back. His body (the sculpt's
   * meshes, his hair) as it is.
   */
  visionKit(mode = 'off') {
    const body = new Set((this.lod ?? []).filter((r) => r[1] === 'person').map((r) => r[0]));
    const arms = [this.parts?.rifle, this.parts?.secondary, this.parts?.knife, this.parts?.sidePistol, this.sword].filter(Boolean);
    const inArms = (o) => {
      for (let p = o; p; p = p.parent) if (arms.includes(p)) return true;
      return false;
    };
    this.visionMode = mode;
    return dressForVision(this.group, mode, { skip: (o) => body.has(o) || !!o.userData.hair, metal: inArms });
  }
  dispose() {
    this.gone = true;
    dropBandages(this);
    this.dropIct();
    for (const s of this.flames ?? []) s.parent?.remove(s);
    if (this.parts.tanks?.userData.onGround) this.parts.tanks.parent?.remove(this.parts.tanks);
    this.drone.parent?.remove(this.drone);
    if (this.parts.pack.userData.onGround) this.parts.pack.parent?.remove(this.parts.pack);
    for (const k of ['rifle', 'helmet', 'pack', 'knife', 'secondary', 'torch']) {
      const o = this.parts[k];
      if (!o) continue;
      if (o.userData.pivot) {
        o.userData.pivot.parent?.remove(o.userData.pivot);
        o.userData.physics.remove(o.userData.body);
      }
    }
    this.group.parent?.remove(this.group);
    disposeBodyHair(this);
    // (his body's bakes let go: WP-FIXPEOPLE)
    fleshRelease(this);
    this.mat.dispose();
    this.nearMat?.dispose();
    this.kitMat?.dispose();
  }
}
// (what is hung on him later, his looks, his kit, his clothes, his weapons put back: fitted to his body too, setBody)
for (const k of ['setLooks', 'setLoadout', 'setOutfit', 'setSword', 'setPrimary', 'setSidearm', 'reequip']) {
  const f = OperatorFigure.prototype[k];
  OperatorFigure.prototype[k] = function (...a) {
    const r = f.apply(this, a);
    if (this.body) this.fitBody();
    return r;
  };
}
