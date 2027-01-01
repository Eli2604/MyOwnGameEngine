import { CUSTOM } from '../ai/customReg.js';
import { NECK_TURN } from '../sim/neckTurn.js';
import { agentBodyOf, bodySex } from '../sim/personLooks.js';
import { ownBody, withHands } from '../sim/body.js';
import { attachToFigure } from '../operator/attachMeshes.js';
import { fallbackClip } from '../ai/customAnims.js';
import { archetypeOf } from '../ai/archetypes.js';
import { outfitFor, manShellOf } from '../ai/agents.js';
import { PRIMARY } from '../ai/loadout.js';
import { carryOn } from '../objects/carry.js';
import { benchPlayDraw } from './benchPlayDraw.js';
import { stepWorldBenchPlays } from '../rig/benchPlayWorld.js';
import { stepWorldVfx } from '../rig/vfxWorld.js';
import * as THREE from 'three';
import { drawsFrom, objectModel } from './objectFiles.js';
const _Yax = new THREE.Vector3(0, 1, 0);
import { loadOperatorAssets, loadAnatAssets, OperatorFigure, PhysicsWorld, MOVING, ONCE, CAR_WORK, operatorStub } from '../operator/rig.js';
import { prefetchAnat, anatReady, applyClothCuts } from '../operator/clothFigure.js';
import { VISION } from './anatomyVision.js';
import { skinMasks } from '../operator/sculptLayers.js';
import { faceStateOf, lifeOf, attendOf } from '../operator/faceAnim.js';
import { statusOf } from '../story/agentStatus.js'; // (an agent's statuses, defined once: dead, down, asleep, alerted, fled, joined: restPose and setMood read them there)
import { SquadViz } from '../operator/squadviz.js';
import { radioSay, shoutSay, flashBang, voiceSay, playVocal } from '../audio/radio.js';
import { speechVolumeAt, voiceOf, vocalFor, vocalRecipe, recipeDur } from '../audio/voice.js';
import { driveFromAI } from '../operator/drive.js';
import { ropeEnds } from '../ai/rope.js';
import { ropeDrawEnds } from '../ai/ropeLines.js';
import { carriesCoil } from '../ai/ropeTeam.js';
import { PACE } from '../ai/patrol.js';
import { lod, updateEvery } from './lod.js';
import { occludee, cullDynamic } from './culling.js';
import { FlashlightPool } from './flashlights.js';
import { PhysicsWorld as RigidWorld, VoxelGridCollider } from '../physics/index.js';
import { zonePhysics } from '../sim/timeZones.js';
import { FigureRagdoll, RAGDOLLS, applyBones, simBones } from '../operator/ragdoll.js';
import { RAGDOLLS_FROM_FILES } from '../physics/ragdoll.js';
import { FigurePool } from './figurePool.js';
import PLACE_FAST from '../files/rules/placeFast.json' with { type: 'json' };
import { bareAssets, stripKit } from './bareFigure.js';
import { showHeld } from './closeCombat.js';
import { CrowdFigures, CROWD_FIG, CROWD_ASTRIDE, CROWD_FOOT_X, figureLook, seedOf } from './crowdFigures.js';
import { astrideOn } from '../sim/mounts.js';
import { teamLooks } from '../ai/friendlyFire.js';
import { pointBones } from '../sim/bodyRagdoll.js';
import { riderIK, dismountPose, DISMOUNT_T } from './riderIK.js';
import { ClimbRouteView } from './climbRoute.js';
import { climbRouteView } from '../ui/routeToggle.js';
import { riderAnim, bikeToWorld, bikeFrame, BIKE_GEO, HIP_UP, RIDER_DROP } from '../sim/bikeDynamics.js';
import { cursor, eventsOf } from '../sim/events.js';
import { RigPointLight } from './lightRig.js';
import { freeGeometry } from './rendererSet.js';
import { people, PEOPLE_FAR, LEVEL, dressOf, farDressOf } from './people.js';
import { dressGate, undressed } from '../operator/dressing.js';
import { shellOn, shellWaits, shellStep, shellOff, shellLooks } from './shellFigure.js';
import { groundProbeOf } from '../operator/groundIK.js';
import { liveTouch } from '../sim/handContacts.js';
import { publishHands } from './animalTack.js';
import { mat, matUnique } from './materials.js';
import SHADER_RULES from '../files/rules/shaderCompile.json' with { type: 'json' };
import ISLE from '../files/rules/isleFrames.json' with { type: 'json' };

/** (driveOperator's) his seed's person's body for the looks he is drawn with, kept per man while they are the same. */
const SEEDED = new WeakMap();
function seededBody(e, looks) {
  const c = SEEDED.get(e);
  if (c && c.looks === looks && c.id === e.id) return c.body;
  const body = agentBodyOf(e, looks);
  SEEDED.set(e, { looks, id: e.id, body });
  return body;
}

/**
 * The soldiers' level of detail (render/lod.js), by their size on the screen (radius ~0.9 m):
 *  0 (over ~120 px, within ~6 m; at most `lod.budgets.character` at once, the nearest): the full
 *    meshes, every small part, the animation every frame;
 *  1 (over ~40 px, to ~18 m): the 'low' meshes (a fifteenth of the triangles), no small gear
 *    (helmet cords, antenna, mic, sheath, belt flash-bang...), the animation every 2nd frame;
 *  2 (over ~12 px, to ~60 m): as 1, the animation every 4th frame;
 *  3 (smaller): as 2, no shadow, the animation every 8th frame; out of view, too (only
 *    its shadow can show).
 * Out of view, the body is not drawn at all (its skinned meshes are culled with a sphere round
 * the figure; before, every figure was drawn wherever it was).
 */
export const FIGURE_LOD = { radius: 0.9, levels: [120, 40, 12], rates: [1, 2, 4, 8], small: 0.08 };

/**
 * Beyond this (m from the camera; in, out: the hysteresis) a city's people, a crowd, the police
 * are drawn as the far crowd is (render/crowdFigures.js: one instanced draw for all of them) and
 * not as full figures (ten draws or more each, twice with the shadow): at 25 m a figure is ~60 px
 * tall and the instanced one, in his outfit's colours and walk, reads the same. Soldiers (their
 * rifles, their kit), and anyone held, aboard, burning or luring, stay full figures.
 */
export const FIGURE_FAR = PEOPLE_FAR; // (render/people.js: one reach for every owner's people)
/**
 * What his figure carries: his loadout, else his kit's primary (ai/loadout.js PRIMARY: 'none' is
 * bare hands), else (neither given: a guard as guards always were) a rifle.
 */
export function loadoutOf(e) {
  if (e.loadout) return e.loadout;
  const P = e.kit ? PRIMARY[e.kit.primary] : null;
  return P ? P.loadout ?? 'rifle' : 'rifle';
}
const CROWD_OUTFITS = new Set(['civilian', 'police', 'riotPolice', 'rioter']);
/** Drawn as the far crowd is, when far enough. */
export function crowdDrawable(e) {
  if (e.held || e.devoured || e.aboard != null || e.onFire > 0 || e.state === 'lure' || e.droneStage) return false;
  // (a formation's men on foot too: a cohort of 48 is drawn as the crowd past the reach, sim/formations.js)
  return !!(e.civilian || e.actor?.act === 'pose' || e.actTask === 'city' || (e.actTask === 'drill' && !e.mount) || e.rioter || e.role === 'police' || e.role === 'riot' || CROWD_OUTFITS.has(e.outfit?.id));
}
/**
 * The people split: those drawn as full figures, those as the far crowd (fullOnes: who was full, for the
 * hysteresis). Each asked of render/people.js (owner 'enemies'): its reach (FIGURE_FAR) and its cap of full
 * figures across every owner's people (a crew and a riot meeting); his level kept (peopleState(e).lv: 0 his
 * full sculpt, 1 the full figure's low one, 2 the crowd) for the figure's detail (lodBefore).
 */
const PSTATE = new WeakMap();
export const peopleState = (e) => {
  let s = PSTATE.get(e);
  if (!s) PSTATE.set(e, (s = {}));
  return s;
};
export function splitFar(list, dist, fullOnes) {
  const full = [];
  const far = [];
  // (everyone of this frame known first: the cut-offs over all of them, FEAT-262)
  if (dist) people.plan('enemies', list.map(dist));
  for (const e of list) {
    const st = peopleState(e);
    if (!dist) {
      st.lv = LEVEL.DETAIL; // (no camera: a test, a precompile: as near as can be)
      full.push(e);
      continue;
    }
    const crowd = crowdDrawable(e);
    // (a fresh set of who was full: nobody was)
    if (crowd && !fullOnes.has(e) && st.lv < LEVEL.CROWD) st.lv = LEVEL.CROWD;
    if (people.ask('enemies', e, dist(e), { crowd, state: st }) < LEVEL.CROWD) {
      full.push(e);
      fullOnes.add(e);
    } else {
      far.push(e);
      fullOnes.delete(e);
    }
  }
  return { full, far };
}

/** What the level of detail switches on a figure: its small parts and its shadow casters. */
/**
 * A man aboard a helicopter (ai/helicopter.js placeCrew: e.frame its axes, e.seatYaw his heading in
 * it): the figure tilted with it. Its basis maps the helicopter's +x (forward) to f; a figure's yaw 0
 * looks along +z, so his turn in its frame is seatYaw + π/2 about its up axis.
 */
const _tiltM = new THREE.Matrix4();
const _tiltQ = new THREE.Quaternion();
const _tiltF = new THREE.Vector3(), _tiltU = new THREE.Vector3(), _tiltR = new THREE.Vector3();
const _Y = new THREE.Vector3(0, 1, 0);
const _carE = new THREE.Euler();
const _hipsTo = new THREE.Vector3();
function tiltAboard(g, e) {
  if (!e.frame || e.aboard == null || e.held) return;
  _tiltM.makeBasis(_tiltF.set(...e.frame.f), _tiltU.set(...e.frame.u), _tiltR.set(...e.frame.r));
  g.quaternion.setFromRotationMatrix(_tiltM).multiply(_tiltQ.setFromAxisAngle(_Y, (e.seatYaw ?? 0) + Math.PI / 2));
}

/**
 * Afloat in a gravity zone (sim/zoneBodies.js m.zoneFloat.rot: [pitch, roll]): the figure turned
 * about his hips (a metre over his feet) as he tumbles; eased there and back (f.floatRot), so the
 * turn comes on as his feet leave the ground and he comes upright again as he lands.
 */
const _flE = new THREE.Euler(), _flQ = new THREE.Quaternion(), _flV = new THREE.Vector3();
function tiltAfloat(g, e, f, dt) {
  const R = e.zoneFloat && !e.dead ? e.zoneFloat.rot : null;
  const c = f.floatRot;
  if (!R && !c) return;
  const to = R ?? [0, 0];
  const cur = c ?? (f.floatRot = [0, 0]);
  const k = Math.min(1, dt * (R ? 3 : 6));
  for (let a = 0; a < 2; a++) cur[a] += Math.atan2(Math.sin(to[a] - cur[a]), Math.cos(to[a] - cur[a])) * k;
  if (!R && Math.abs(cur[0]) + Math.abs(cur[1]) < 1e-3) {
    f.floatRot = null;
    return;
  }
  _flQ.setFromEuler(_flE.set(cur[0], 0, cur[1], 'XYZ'));
  g.quaternion.multiply(_flQ);
  // (about the hips: his feet swing round them, not round his feet)
  _flV.set(0, 1, 0).applyQuaternion(g.quaternion);
  g.position.set(e.p[0], e.p[1] + 1 - _flV.y, e.p[2]).add(_flV.set(-_flV.x, 0, -_flV.z));
}

/** A man in a car's seat (not a bike's: its own branch) whose clip is a car clip (sim/cars.js placeAboard, sim/occupants.js): drawn in it. */
/**
 * A man at rest on a seat or in bed (sim/acts.js sit: e.seated; a city resident at rest:
 * world/life/life.js onFurniture, e.furnSpot; the clips sitChair, deskSit, sleep) as the figures that are
 * not the sculpted one draw him: 'sit' (hips on the seat: his root 0.47 m under it, thighs forward,
 * shins down, the rifle lowered), 'lie' (on his back along where he faces), or null.
 */
export function restPose(e, now = 0) {
  if (!e || e.dead || e.held || e.inCar || (e.moving && !e.seated)) return null;
  if (statusOf(e, now).asleep) return 'lie'; // (asleep, however the sim sets it: anim 'sleep', asleep, cur.kind 'sleep')
  if (e.seated || e.anim === 'sitChair' || e.anim === 'deskSit') return 'sit';
  return null;
}
export const SIT_HIPS = 0.47; // m over his root: the seat (sim/acts.js puts the root 0.47 m under it)

/**
 * His clips played his way (the Rig's animation editor: e.animAdjust, from his agent's `anim`,
 * ai/agents.js; operator/animAdjust.js): set on his figure when it changes (none: the figure is not
 * touched).
 */
export function adjustFigure(f, e) {
  const s = e.animAdjust ?? null;
  if (f.adjustOf === s) return false;
  f.adjustOf = s;
  f.setAnimAdjust?.(s);
  return true;
}
export const carSeated = (e) => !!(e.inCar && !e.inCar.bk && CAR_WORK[e.anim] && !e.boarding && !e.dead && !e.ejected && !e.held);

/**
 * A man in a car's seat, or getting into it, as the figures that are not the sculpted one draw him
 * (the plain guard below, the crowd's stand-in: what is seen until the sculpted figures have
 * loaded, a minute in a slow browser): { k, lean } — how far down into the sitting pose he is (0
 * standing at the door, 1 seated: his hips on the cushion) and how far his back leans against the
 * seat back (rad: a man upright in a car seat is taller than its roof is high), or null. Getting
 * in (sim/occupants.js stepBoarding): standing while he walks up and opens the door, down into the
 * seat as his hips go down onto it (step by step: sim/carEntry.js, e.carIK.sit; by the clip's plain
 * tracks: over the first third of his way in), then seated as he pulls the door shut; getting out the
 * same backwards. (Before, these figures stood in the seat: their head out through the roof.)
 */
export const CAR_LEAN = 0.3;
/**
 * His hand on a car door's handle while he gets in or out (sim/occupants.js doorHand, FEAT-260): the
 * figure's IK pose (operator/rig.js setIKPose) with that hand on the handle where the door has swung
 * it, by its weight over the clip's own reach (the clip's hand goes there roughly; this puts it on
 * it, and keeps it on it as the door turns). null: no hand on a door.
 */
export function doorIK(e, out = null) {
  const H = e?.doorHand;
  if (!H || !(H.w > 1e-3) || e.dead || !H.p) return null;
  const v = out?.hands?.[H.hand] ?? new THREE.Vector3();
  v.set(H.p[0], H.p[1], H.p[2]);
  // (reach: leaning out to it when his arm alone does not get there: operator/rig.js reachFor)
  return { hands: { [H.hand]: v }, w: { hands: Math.min(1, H.w), feet: 0, seat: 0 }, reach: true };
}
/**
 * Getting into or out of a shaped car step by step (sim/carEntry.js, e.carIK from sim/boarding.js, FEAT-328):
 * the figure's IK pose with his hip joints' middle (seat), his ankles (feet, the knees their way), his hands
 * on the car's points (the handle where the door has swung it, the door frame, the wheel), his back bent by
 * its lean (under the door frame), each by its weight over the clip's own. null: not getting in or out so.
 */
export function carEntryIK(e, out = null) {
  const K = e?.carIK;
  if (!K || e.dead || !K.hips) return null;
  const o = out ?? { hands: { L: null, R: null }, feet: { L: null, R: null }, knee: { L: null, R: null }, seat: null, w: {}, reach: true };
  const v = (prev, p) => (p ? (prev ?? new THREE.Vector3()).set(p[0], p[1], p[2]) : null);
  o.seat = v(o.seat, K.hips);
  for (const s of ['L', 'R']) {
    o.hands[s] = v(o.hands[s], K.hands[s]);
    o.feet[s] = v(o.feet[s], K.feet[s]);
    o.knee[s] = K.kneeDir?.[s] ? v(o.knee[s], K.kneeDir[s]).normalize() : null;
  }
  o.lean = K.lean;
  o.w = { hands: K.w.hands, feet: K.w.feet, seat: K.w.seat };
  o.reach = !!K.reach;
  return o;
}
/** A belayer's hands where they hold the rope (sim/climbGym.js belayHands: e.belayHands { L, R, w }): the figure's IK pose. */
export function belayIK(e, out) {
  const H = e?.belayHands;
  if (!H?.L || !H?.R) return null;
  out.hands.L.set(H.L[0], H.L[1], H.L[2]);
  out.hands.R.set(H.R[0], H.R[1], H.R[2]);
  out.w.hands = H.w ?? 1;
  return out;
}
export function carRest(e) {
  if (!e || e.dead || e.held || e.ejected || e.body) return null;
  // (step by step, FEAT-328: how far down into the seat his hips are)
  if (e.carIK && (e.boarding || e.alighting)) {
    // (they have no IK: down into the sit by the time his hips are half way down, before they come in under the roof)
    const u = Math.min(1, e.carIK.sit / 0.5), k = u * u * (3 - 2 * u);
    return k > 0 ? { k, lean: CAR_LEAN * k } : null;
  }
  // (by the clip's plain tracks, a car with no door of its body: down into the sit over the first third of
  // his way in from the door (ducking at it), up out of it over the last third of his way out: sim/boarding.js R.sit)
  const B = e.boarding, A = e.alighting;
  const R = B && !e.inCar ? B.run : A ? A.run : null;
  if ((B && !e.inCar) || A) {
    const w = R?.sit;
    if (!(w > 0)) return null;
    const u = Math.min(1, w / 0.3), k = u * u * (3 - 2 * u);
    return { k, lean: CAR_LEAN * k };
  }
  if (e.anim === 'tankHatch') return null; // (a tank commander standing in his hatch)
  if (e.inCar?.seats && !e.inCar.bk) return { k: 1, lean: CAR_LEAN };
  return null;
}
/**
 * A man on a motorcycle or a bicycle as the figures that are not the sculpted one draw him (the far
 * crowd's stand-in, render/crowdFigures.js; the plain guard until the sculpted figures load):
 * astride, not standing on it. hip: his hip joints' middle in the world (HIP_UP over the saddle, with
 * the bike's lean and wheelie), hipY: that over his root (the figure's own frame), quat: the figure
 * turned with the bike ([x, y, z, w]: its lean, pitch and heading), thigh: the thighs forward (rad;
 * the knees bent back by CROWD_ASTRIDE.knee of it, the legs out either side), pedal: the pedalling's
 * rate (rad/s; 0: the feet still on the pegs). null if he is not on one.
 */
const _bq = new THREE.Quaternion(), _bm = new THREE.Matrix4(), _bY = new THREE.Vector3(0, 1, 0);
export function bikeStandIn(e) {
  const c = e?.onBike;
  if (!c?.bk || e.dead || e.ejected) return null;
  const s = c.seats?.find((q) => q.who === e) ?? c.seats?.find((q) => q.drive);
  if (!s) return null;
  const kind = c.bk.kind === 'bicycle' ? 'bicycle' : 'motorcycle';
  const G = BIKE_GEO[kind];
  const y = G.seatTop + (s.drive ? 0 : s.at[1] - c.spec.B.seatH) + HIP_UP;
  const F = bikeFrame(c);
  _bm.makeBasis(_bv.set(...F.f), _bv2.set(...F.u), _bv3.set(...F.r));
  _bq.setFromRotationMatrix(_bm).multiply(_tiltQ.setFromAxisAngle(_bY, Math.PI / 2));
  const A = riderAnim(c, s, e);
  return {
    hip: bikeToWorld(c, [s.at[0], y, s.at[2]]), hipY: y - (s.at[1] - RIDER_DROP), quat: _bq.toArray(),
    thigh: kind === 'bicycle' ? 0.35 : 0.8, pedal: A.anim === 'bikePedal' ? Math.max(2, Math.abs(c.u ?? 0) / c.spec.B.wheelR / 2.6) : 0,
  };
}
const _bv = new THREE.Vector3(), _bv2 = new THREE.Vector3(), _bv3 = new THREE.Vector3();

/**
 * His figure's IK pose astride a saddle (FEAT-321): S, sim/mounts.js astrideOn (the world's frame, which is the
 * figure's parent's): his hip joints' middle onto its seat, his feet into its stirrups, his knees bent out round its
 * barrel; his hands left to the clip (the reins, a lance, a sword, a bow). One object kept on the figure.
 */
export function mountIK(f, S) {
  const P = (f.mountIKPose ??= { seat: new THREE.Vector3(), hands: { L: null, R: null }, feet: { L: new THREE.Vector3(), R: new THREE.Vector3() }, knee: { L: new THREE.Vector3(), R: new THREE.Vector3() }, w: { seat: 1, feet: 1, hands: 0 }, reach: false });
  const parent = f.group?.parent ?? null;
  if (parent) parent.updateMatrixWorld();
  const put = (v, p) => (v.set(p[0], p[1], p[2]), parent ? parent.localToWorld(v) : v);
  put(P.seat, S.hips);
  for (const s of ['L', 'R']) {
    put(P.feet[s], S.feet[s]);
    P.knee[s].set(S.knee[s][0], S.knee[s][1], S.knee[s][2]);
    if (parent) P.knee[s].transformDirection(parent.matrixWorld);
  }
  return P;
}
/**
 * A man astride a saddle as the figures that are not the sculpted one draw him (the far crowd's stand-in, the plain
 * guard): his hips on it, his legs apart down either side to its stirrups, not seated with them through its body.
 * { hip (his hip joints' middle in the world), hipY (that over his root), quat (turned with it), thigh (rad), splay
 * (m: his feet out from where they stand) } or null (no saddle: standing in a howdah).
 */
export function mountStandIn(e) {
  if (!e?.mount || e.dead) return null;
  const S = astrideOn(e.mount, e);
  if (!S) return null;
  const y = e.mount.yaw ?? 0;
  return { hip: S.hips, hipY: S.hips[1] - e.p[1], quat: [0, Math.sin(y / 2), 0, Math.cos(y / 2)], thigh: S.thigh, splay: Math.max(0, S.across - CROWD_FOOT_X) };
}

/**
 * The plain figure posed as a ragdoll the sim has (sim/bodyRagdoll.js m.body.bones: each part's
 * bone frame in the world, { p, q }; identity is the rig's rest pose, as the plain figure's own is
 * near enough): his hips where its pelvis is, every part turned as its body is, from its parent's.
 */
const _pq0 = new THREE.Quaternion(), _pq1 = new THREE.Quaternion();
const rel = (o, parent, child) => {
  if (!parent || !child) return;
  _pq0.set(parent.q[0], parent.q[1], parent.q[2], parent.q[3]).invert();
  o.quaternion.copy(_pq0.multiply(_pq1.set(child.q[0], child.q[1], child.q[2], child.q[3])));
};
export function posePlain(f, B) {
  f.g.position.set(0, 0, 0);
  f.g.rotation.set(0, 0, 0);
  f.hips.position.set(B.hips.p[0], B.hips.p[1], B.hips.p[2]);
  f.hips.quaternion.set(B.hips.q[0], B.hips.q[1], B.hips.q[2], B.hips.q[3]);
  rel(f.torso, B.hips, B.spine);
  rel(f.head, B.spine, B.neck);
  // (the plain figure's left limbs are on its -x side: the rig's right ones)
  for (const [p, s] of [['L', 'R'], ['R', 'L']]) {
    const leg = f['leg' + p], arm = f['arm' + p];
    rel(leg.upper, B.hips, B['thigh' + s]);
    rel(leg.lower, B['thigh' + s], B['shin' + s]);
    leg.foot.rotation.set(0, 0, 0);
    rel(arm.upper, B.spine, B['upperArm' + s]);
    rel(arm.lower, B['upperArm' + s], B['foreArm' + s]);
  }
  f.torch.visible = false;
}
/** A seated stand-in turned with his car (its pitch and roll too), as the sculpted figure is. */
function carTurn(g, e) {
  const c = e.inCar;
  if (!c?.seats || c.yaw == null) return;
  g.quaternion.setFromEuler(_carE.set(c.roll ?? 0, c.yaw, c.pitch ?? 0, 'YZX')).multiply(_tiltQ.setFromAxisAngle(_Y, Math.PI / 2));
}

function prepareLod(f) {
  f.autoDetail = false; // (the level of detail below decides, not the distance in onBeforeRender)
  f.lodState = {};
  f.lodDt = 0;
  f.lodHidden = new Set();
  const skip = new Set([f.drone, f.goggles, f.ctrl, f.thermal, f.nade, f.flashHand, f.rope, f.flash, ...(f.zones ?? [])].filter(Boolean));
  f.lodSkip = skip;
  const sphere = new THREE.Sphere();
  f.lodSmall = [];
  f.lodCasters = [];
  const walk = (o) => {
    if (skip.has(o)) return;
    if (o.isSkinnedMesh) {
      // culled when out of view: a sphere round the whole figure (whatever its pose)
      o.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 2.2);
      o.frustumCulled = true;
    } else if (o.isMesh && o.geometry) {
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      sphere.copy(o.geometry.boundingSphere);
      if (sphere.radius * o.scale.x < FIGURE_LOD.small) f.lodSmall.push(o);
    }
    if (o.isMesh && o.castShadow) f.lodCasters.push(o);
    for (const c of o.children) walk(c);
  };
  walk(f.group);
}

/**
 * The skinned parts put on a figure after prepareLod (its kit, a beard, a coat's skirts, the anatomy's layers:
 * operator/rig.js and kitGear.js make them never culled): culled with him, by the same sphere round the whole
 * figure; and the sphere the culling looks at him by grown to hold what he holds. Called now and then by the
 * culling (render/culling.js occludee's upkeep).
 */
const FIGURE_REACH = 1.4; // m from his hips: a man's body, whatever his pose
const _reachS = new THREE.Sphere();
const _reachV = new THREE.Vector3();
function cullNewParts(f) {
  const skip = f.lodSkip;
  const hips = f.bones?.hips;
  if (hips) _reachV.setFromMatrixPosition(hips.matrixWorld);
  let reach = FIGURE_REACH;
  const walk = (o) => {
    if (skip?.has(o)) return;
    if (o.isSkinnedMesh && o.frustumCulled === false) {
      o.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 2.2);
      o.frustumCulled = true;
      o.userData.cull = 'part';
    } else if (hips && o.isMesh && !o.isSkinnedMesh && !o.isInstancedMesh && o.visible && o.geometry?.attributes.position?.count) {
      // (what he holds: a rifle, a pike, a banner reach further than his body: his sphere grown to hold them)
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      _reachS.copy(o.geometry.boundingSphere).applyMatrix4(o.matrixWorld);
      const r = _reachS.center.distanceTo(_reachV) + _reachS.radius;
      if (r > reach && r === r) reach = r;
    }
    for (const c of o.children) if (c.visible) walk(c);
  };
  walk(f.group);
  if (f.lodPerson?.userData.occludee) f.lodPerson.userData.occludee.radius = Math.min(reach, 12);
}

/** What the lips say when a figure talks with no line of its own (a tavern's talk, a quay's): never heard, only seen. */
const MURMUR = ['Aye, so they say, and more besides.', 'No, no. Not before the tide turns.', 'I had it from the mate himself, mind you.', 'Well, and what of it? A man must eat.', 'Fair winds, then, and a dry berth.'];

/** Before the figure's update: its level; full detail back on when it comes near. */
function lodBefore(f, e, k) {
  const R = FIGURE_LOD.radius;
  const lv = lod.level(f.lodState, e.p[0], e.p[1] + R, e.p[2], R, FIGURE_LOD.levels, 'character');
  // (his full sculpt: the nearest on the screen of this owner's (the 'character' budget) and of everyone's people (render/people.js))
  const pl = PSTATE.get(e)?.lv ?? LEVEL.DETAIL;
  f.setDetail(lv === 0 && pl === LEVEL.DETAIL);
  if (lv === 0 && f.lodHidden.size) {
    for (const m of f.lodHidden) m.visible = true;
    f.lodHidden.clear();
  }
  // (the nearest: matched to how he moves, his feet held where they are down: operator/motionMatch.js, FEAT-340)
  f.motionNear = lv === 0;
  // (his rung, for what is done only close up: his feet fitted to the ground, operator/groundIK.js feetFitAt, WP-ANIM3)
  f.lodRung = lv;
  const shadow = lv < 3;
  if (f.lodShadow !== shadow) {
    f.lodShadow = shadow;
    for (const m of f.lodCasters) m.castShadow = shadow;
  }
  // the animation: every frame near, less often further off or out of view (staggered)
  // (a rider within ~40 m every frame: posed every other one his hands stayed where the bars were as
  // they turned, off the grips)
  // (hidden behind the world, render/culling.js: as one out of view)
  const every = f.lodState.inView && !f.lodPerson?.userData.occluded ? (e.onBike && lv <= 1 ? 1 : updateEvery(lv, FIGURE_LOD.rates)) : FIGURE_LOD.rates.at(-1);
  return every <= 1 || (lod.frame + k) % every === 0;
}

/**
 * A pooled figure made over for someone else (render/figurePool.js): what it kept of the last one
 * it drew (his speed, his looks, outfit and kit as shown, his stains, the squad AI's state, a
 * clip under way) forgotten, so the next update draws him as a new figure would.
 */
const NOT_YET = Symbol('not yet');
export function resetFigure(f) {
  f.prev = null;
  f.speed = 0;
  f.slope = 0;
  f.looksOf = NOT_YET;
  f.outfitShown = null;
  f.kitShown = null;
  f.stainsSeen = 0;
  f.aiState = null;
  f.animT = f.rollT = f.previewT = undefined;
  f.rideIK = f.rodeOn = f.offBike = f.rideEase = null;
  f.lodDt = 0;
  f.group.visible = true;
  undressed(f);
  f.play?.('idle', { restart: true, fade: 0 });
  return f;
}

/** After it: the small parts hidden away from full detail. */
function lodAfter(f) {
  if (f.lodState.level === 0) return;
  for (const m of f.lodSmall)
    if (m.visible) {
      m.visible = false;
      f.lodHidden.add(m);
    }
}

/**
 * The guards: soldiers in armour, with human proportions (1.8 m), built from
 * shaped parts on a small skeleton (hips, torso, head, arms and legs with elbows
 * and knees) so they walk, run, aim and burn.
 *
 *  - Body: a lathed torso (broad chest, narrow waist), tapered limbs with rounded
 *    joints, gloves and boots with a proper profile; olive fatigues.
 *  - Armour: a plate carrier with curved front and back plates, side panels,
 *    shoulder straps and pouches; layered shoulder plates, elbow and knee pads,
 *    shin guards, a belt with holster and pouches; a small power pack.
 *  - Helmet: a shell over the head with a brow, ear guards and a dark glass visor
 *    over the face; a thin light strip under the visor and a status light show
 *    what they are up to: cyan on patrol, amber when they come to look, red once
 *    they have seen you; dark when they are down.
 *  - A bullpup rifle (a proper outline: stock, grip, magazine, optic, barrel),
 *    held at low ready, raised to look; a torch when they set a lure fire.
 */
/**
 * His shapes are a library file (WP-L): creatures/humans/guard, made by git e0001b44:scripts/makeRenderFiles.mjs from the code that
 * built him here (git e0001b44:scripts/renderFiles/enemies.mjs): a piece a part of him in one stuff ('Torso plate', 'Head light' …),
 * on the pivots he is posed by (hips, torso, head, shoulders, thighL/R, shinL/R, footL/R, upperArmL/R, forearmL/R,
 * handL/R, rifle), each drawn in his kit's material for that stuff (GUARD_LOOK); his hand torch the library's
 * (kit/tools/torch, as the operator's). main.js reads both before a scene opens (render/objectFiles.js drawsFrom).
 */
export const GUARD_OBJECT = 'creatures/humans/guard';
export const GUARD_TORCH = 'kit/tools/torch';
drawsFrom(GUARD_OBJECT, GUARD_TORCH);
/** A piece's stuff (the end of its name) → his kit's material (this.mats; light: his own status light). */
const GUARD_LOOK = { cloth: 'fatigue', 'dark cloth': 'fatigueDark', plate: 'plate', 'dark plate': 'plateDark', webbing: 'webbing', rubber: 'rubber', metal: 'metal', gun: 'gun', visor: 'glass' };
const C = {
  fatigue: 0x4b5240, // olive
  fatigueDark: 0x353a2e,
  plate: 0x55595c, // painted grey armour
  plateDark: 0x34373a,
  webbing: 0x3d4232,
  rubber: 0x1c1d1e,
  metal: 0x808589,
  gun: 0x222427,
};

const SCULPTED = new WeakMap();
/** His own (or his side's) looks over his sculpt's clothes and groom: one object per dress and looks (a figure's looks change only when they do). */
function sculptedOver(D, own) {
  const c = SCULPTED.get(D);
  if (c && c.own === own) return c.looks;
  const looks = { ...D.looks, ...(own ?? {}), cloth: D.looks.cloth, groom: own?.groom ?? D.looks.groom };
  SCULPTED.set(D, { own, looks });
  return looks;
}

export class EnemyRenderer {
  constructor(scene, flames) {
    this.scene = scene;
    this.flames = flames;
    this.figures = [];
    // the lights the figures may need, in the scene from the start (dark until used): a light added
    // later recompiles every lit shader in the scene, twice over with the composer's pass (in
    // software, ~40 s each: the page stood still as the first people of a riot came near)
    this.flashPool = new FlashlightPool(scene); // weapon lights and hand torches
    this.flashLight = new RigPointLight(0xfff8ee, 0, 30, 1.5); // a flash-bang's flash
    scene.add(this.flashLight);
    // (the kit by what it is: render/materials.js)
    const std = (kind, color, roughness, metalness) => mat(kind, { color, rough: roughness, metal: metalness });
    this.mats = {
      fatigue: std('fabric', C.fatigue, 0.92),
      fatigueDark: std('fabric', C.fatigueDark, 0.92),
      plate: std('plasticMatte', C.plate, 0.55, 0.25),
      plateDark: std('plasticMatte', C.plateDark, 0.55, 0.3),
      webbing: std('fabric', C.webbing, 0.95),
      rubber: std('rubber', C.rubber, 0.8),
      metal: std('steel', C.metal, 0.35),
      gun: std('gunmetal', C.gun, 0.45, 0.6),
      glass: mat('glass', { color: 0x0b1014, rough: 0.08, metal: 0.9, transparent: false, opacity: 1 }),
    };
  }

  /**
   * A scene change (render/rendererSet.js): the plain figures' pool let go (each its own geometry: a
   * crowd's worth stayed hidden in the scene for the session); built again as a scene needs them.
   */
  clear() {
    for (const f of this.figures) freeGeometry(f.g);
    this.figures.length = 0;
  }

  /**
   * A scene change (render/rendererSet.js): as clear(); and a world that is the same place built again by an edit
   * (main.js load: world.rebuildOf the one it replaces, the one these figures were drawn in) keeps its full figures:
   * given back to the pool at its first frame, each man taking the one he had (render/figurePool.js release), only
   * the new ones built (a group placed: its men alone, not the whole place's again; WP-PLACEFAST,
   * files/rules/placeFast.json figures.keep).
   */
  setWorld(w) {
    this.clear();
    this.keepFor = PLACE_FAST.figures?.keep !== false && w?.rebuildOf && this.opWorld && w.rebuildOf === this.opWorld ? w : null;
  }

  figure() {
    const M = this.mats;
    const g = new THREE.Group();
    // own lights: their colour shows the guard's state
    const glow = matUnique('plastic', { color: 0x061014, emissive: 0x30d8ff, emissiveIntensity: 2.5, rough: 0.3 });
    const F = objectModel(GUARD_OBJECT);
    if (!F) throw new Error(`EnemyRenderer: ${GUARD_OBJECT}'s files are not read yet (render/objectFiles.js loadObjectFiles)`);
    g.add(F.group);
    // (each piece in his kit's material by its stuff: the file's geometry, shared, never disposed)
    for (const p of F.pieces.keys()) {
      const stuff = Object.keys(GUARD_LOOK).concat('light').find((k) => p.endsWith(` ${k}`) && !(k === 'cloth' && p.endsWith(' dark cloth')) && !(k === 'plate' && p.endsWith(' dark plate')));
      for (const m of F.meshesOf(p)) {
        m.material = stuff === 'light' ? glow : M[GUARD_LOOK[stuff]] ?? M.fatigue;
        m.castShadow = true;
        m.receiveShadow = true;
      }
    }
    const N = (n) => F.nodes.get(n);
    const hips = N('hips'), torso = N('torso'), head = N('head'), rifle = N('rifle');
    const limb = (a, b, c) => ({ upper: N(a), lower: N(b), [c.startsWith('hand') ? 'hand' : 'foot']: N(c) });
    const legL = limb('thighL', 'shinL', 'footL'), legR = limb('thighR', 'shinR', 'footR');
    const armL = limb('upperArmL', 'forearmL', 'handL'), armR = limb('upperArmR', 'forearmR', 'handR');
    const flash = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.22, 8, 1, true), new THREE.MeshBasicMaterial({ color: 0xffd080, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    flash.rotation.x = Math.PI / 2;
    flash.position.set(0, 0, 0.64);
    flash.visible = false;
    rifle.add(flash);
    // --- torch (for setting lure fires), in the left hand: the library's
    const T = objectModel(GUARD_TORCH);
    const torch = T ? T.group : new THREE.Group();
    torch.position.set(0, -0.08, 0.05);
    torch.rotation.x = 1.2;
    torch.visible = false;
    armL.hand.add(torch);
    this.scene.add(g);
    return { g, hips, torso, head, legL, legR, armL, armR, rifle, torch, glow, visorMat: glow, state: '', flash, stains: 0 };
  }

  /** A blood stain soaking into the clothes at a wound (on the part that was hit). */
  stain(f, zone) {
    this.stainMat ??= mat('fabric', { color: 0x3a0505, rough: 0.55, wet: 0.6, maps: false });
    const part = { head: f.head, torso: f.torso, armL: f.armL.upper, armR: f.armR.upper, legL: f.legL.upper, legR: f.legR.upper }[zone] ?? f.torso;
    const at = { head: [0, 0.12, 0.1], torso: [0, 0.18 + Math.random() * 0.2, 0.16], armL: [0, -0.15, 0.05], armR: [0, -0.15, 0.05], legL: [0, -0.2, 0.07], legR: [0, -0.2, 0.07] }[zone] ?? [0, 0.2, 0.16];
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.05 + Math.random() * 0.03, 10, 6), this.stainMat);
    m.scale.set(1, 1.3, 0.35);
    m.position.set(at[0] + (Math.random() - 0.5) * 0.06, at[1], at[2]);
    part.add(m);
  }

  /** Lights by his status (story/agentStatus.js statusOf, the one list): cyan on patrol, amber investigating, red alerted, dim blue asleep, dim brown down, off when dead. now: the world's time (for knockedUntil). */
  setMood(f, e, now = 0) {
    const st = statusOf(e, now);
    const mood = st.dead ? 'dead' : st.asleep ? 'sleep' : st.down ? 'down' : e.state === 'investigate' ? 'look' : st.alerted ? 'alert' : 'calm';
    if (mood === f.state) return;
    f.state = mood;
    const L = { calm: [0x30d8ff, 2.5], look: [0xffb020, 2.5], alert: [0xff2a1a, 2.5], sleep: [0x2a4a8a, 0.7], down: [0x553311, 0.6], dead: [0x000000, 0] }[mood];
    f.glow.emissive.setHex(L[0]);
    f.glow.emissiveIntensity = L[1];
  }

  /**
   * In the browser everyone is drawn as the sculpted operator (operator/rig.js) once it is built
   * (a few seconds, in workers); until then, and in Node, as the guards above.
   */
  useOperator(world) {
    // (whether this scene draws anyone as the operator: main.js figuresStatus waits on them only then)
    this.opNeeded = (world?.enemies?.length ?? 0) > 0 || !!world?.city;
    // (anyone in clothes by patterns, his own or his archetype's sculpt (a magician's robe): the bare body under
    // them sculpted with the soldier's, not when the first comes near; the figures not ready till it is in)
    // (again as people come: a gym's members arrive after the scene is in)
    if (this.anatWorld !== world || this.anatN !== (world?.enemies?.length ?? 0)) {
      const same = this.anatWorld === world;
      this.anatWorld = world;
      this.anatN = world?.enemies?.length ?? 0;
      this.anatNeeded = (same && this.anatNeeded) || (typeof window !== 'undefined' && typeof Worker !== 'undefined' && (world?.enemies ?? []).some((e) => !!dressOf(e, world).looks?.cloth));
      if (this.anatNeeded) prefetchAnat(loadAnatAssets);
    }
    if (this.op) return true;
    // (a city: its people will come near; loaded before they do)
    if (!this.opLoading && ((world?.enemies?.length ?? 0) > 0 || world?.city) && typeof window !== 'undefined' && typeof Worker !== 'undefined') {
      this.opLoading = true;
      this.opTimes = { t0: performance.now() }; // (where the wait went: the sculpt, the compile; main.js figuresStatus)
      // the figures' program compiling from now, beside the sculpt, not after it (operator/rig.js operatorStub)
      // (WP-OPCOMPILE3: his near program, the one the scene's figures start on: operatorStub near)
      const stub = this.precompile ? operatorStub({ near: true }) : null;
      if (stub)
        try {
          this.early = Promise.resolve(this.precompile(stub)).then(() => (this.opTimes.compiled = Math.round(performance.now() - this.opTimes.t0)), () => {});
          // (and their stand-in's, small: drawn in their place till their own is in, PLAN3 GC)
          this.earlyLite = Promise.resolve(this.compileLite(stub)).then(() => (this.opTimes.lite = Math.round(performance.now() - this.opTimes.t0)), () => {});
        } catch {
          // (compiled with the first figure, then: warmUp)
        }
      // (and the bare body's parts, for those who are no soldiers: sculpted beside the soldier's)
      if (world.enemies?.some((e) => e.body === 'bare')) bareAssets();
      // (a failed load is said and tried again later, not swallowed: else everyone stays a stand-in
      // for good, with no weapons, outfits or clips)
      loadOperatorAssets({ lod: 'game' }).then(
        (a) => this.warmUp(a),
        (err) => {
          console.error('the figures did not load:', err);
          setTimeout(() => (this.opLoading = false), 5000);
        },
      );
    }
    return false;
  }

  /** The stand-in's program of every material of obj that gives one (userData.standIn) compiled ahead: → the precompile's promise. */
  compileLite(obj) {
    const swapped = [];
    obj.traverse((o) => {
      const s = o.material?.userData?.standIn;
      if (s && !Array.isArray(o.material)) swapped.push([o, o.material]), (o.material = s);
    });
    try {
      return swapped.length ? this.precompile(obj) : null;
    } finally {
      for (const [o, m] of swapped) o.material = m;
    }
  }

  /**
   * The figures' shaders compiled before the first is drawn (render/view.js precompile: in the
   * background where the browser can, KHR_parallel_shader_compile): one figure, made and compiled
   * off the scene. Their surface is a large shader; in software it took half a minute or more,
   * and the page stood still in the frame the first one came into view. Until then the people
   * are drawn as the far ones are (standIns).
   */
  async warmUp(A) {
    if (this.opTimes) this.opTimes.loaded = Math.round(performance.now() - this.opTimes.t0);
    if (this.precompile) {
      try {
        const f = new OperatorFigure(A, { zones: false, loadout: 'rifle', near: true });
        f.setOutfit?.({ id: 'civilian', cloth: [0.4, 0.4, 0.4], mix: 1 });
        // (and the garments' program, for a scene of people in clothes by patterns: one of them dressed)
        const clad = this.anatNeeded ? (this.opWorld ?? this.anatWorld)?.enemies?.find((e) => dressOf(e, this.anatWorld).looks?.cloth) : null;
        if (clad) f.setLooks?.({ seed: 'warmUp', ...dressOf(clad, this.anatWorld).looks });
        for (const it of f.cloth?.items ?? []) it.mesh.visible = true; // (shown: compile draws only what is seen)
        // (at most a few seconds: where the browser cannot compile in the background, compileAsync
        // may never settle, and the figures must not wait on it; they compile when first drawn then)
        // (precompileWait: render/view.js, longer where the browser compiles in the background)
        // (their own program started, not waited for: ~45 s on D3D from a cold cache; they are drawn as its
        // stand-in meanwhile, operator/shader.js makeOperatorLite, render/asyncCompile.js; the stand-in's waited for)
        this.precompile(f.group);
        await Promise.race([this.compileLite(f.group), new Promise((r) => setTimeout(r, this.precompileWait ?? 4000))]);
        // (WP-SHADERCOST: kept till his own programs are in, not disposed now: three let them go with his material (no figure
        // of the scene had them yet) and the driver's compile was thrown away, the scene's figures compiling them again)
        this.holdWarm(f);
      } catch {
        // (compiled when first drawn, then)
      }
    }
    if (this.opTimes) this.opTimes.ready = Math.round(performance.now() - this.opTimes.t0);
    this.op = A;
  }

  /**
   * (WP-SHADERCOST) The warm-up's figure disposed once his programs are ready (this.programReady: render/view.js, three's
   * program polled), or after src/files/rules/shaderCompile.json warmUp.holdMs; at once where nothing polls them.
   */
  holdWarm(f) {
    const mats = new Set();
    f.group.traverse((o) => o.material && !Array.isArray(o.material) && mats.add(o.material));
    const t0 = performance.now(), hold = SHADER_RULES.warmUp?.holdMs ?? 0;
    const check = () => {
      let ready = true;
      try {
        ready = !this.programReady || [...mats].every((m) => this.programReady(m));
      } catch {
        ready = true;
      }
      if (ready || performance.now() - t0 > hold) f.dispose();
      else setTimeout(check, 500);
    };
    check();
  }

  updateOperators(world, time) {
    const list = world.enemies;
    const dt = this.lastTime == null ? 0 : Math.min(0.1, Math.max(0, time - this.lastTime));
    this.lastTime = time;
    for (const f of this.figures) f.g.visible = false;
    if (this.opWorld !== world) {
      // a new scene: new figures and physics; its figures kept (given back to the pool, render/figurePool.js release) when
      // it is the same place built again by an edit (setWorld: keepFor, WP-PLACEFAST: each man takes his own again) or the
      // next area of a world of places crossed into (render/view.js setWorld: crossTo, WP-ISLEFRAMES: its people take
      // those of their kind)
      const keep = !!this.pool && (this.keepFor === world || this.crossTo === world);
      this.keepFor = this.crossTo = null;
      if (keep) this.pool.release();
      else this.pool?.clear();
      // the figures: built a few a frame, the nearest first, and given back for reuse (render/figurePool.js)
      if (!keep) this.pool = this.makePool();
      // the dead go limp: ragdolls (physics/ragdoll.js) on the world's voxels, drawn only (the sim keeps its own body)
      this.ragWorld = new RigidWorld({ collider: VoxelGridCollider.fromWorld(world, { floors: true }), substeps: 3 });
      this.opWorld = world;
      cursor(this, 'enemies', { from: 'now' }).reset(eventsOf(world));
      this.physics = new PhysicsWorld({
        ground: () => -100,
        solid: (x, y, z) => {
          const i = world.voxelAt(x, y, z);
          return i >= 0 && world.mat[i] > 0;
        },
      });
      this.viz ??= new SquadViz(this.scene);
    }
    this.updatePeople(world, time, list, dt);
  }

  /** The figures' pool (render/figurePool.js): how a figure is built, made over, hidden, given back. */
  makePool() {
    return new FigurePool({
      build: (e, loadout) => this.buildOperator(loadout),
      // (the bare body for those who are no soldiers, e.body 'bare': a voyage's seamen, a tavern's people)
      // (a man whose body is a picture's shell, his looks.shell: a figure of his own, the shell put on it, FEAT-472
      // WP-SHELLWORLD, render/shellFigure.js; given back, kept for the next man of the same shell and loadout, his shell on it)
      loadout: (e) => (manShellOf(e) ? `shell:${manShellOf(e)}|${loadoutOf(e)}` : e.body === 'bare' ? 'bare:unarmed' : loadoutOf(e)),
      // (who he is over a rebuild of his place: release; his name and his object's place in the scene)
      who: (e) => `${e.objIndex ?? -1}|${e.name ?? ''}|${e.group ?? ''}`,
      reset: (f) => resetFigure(f),
      hide: (f) => {
        f.ragdoll?.dispose();
        f.ragdoll = null;
        f.group.visible = false;
      },
      reusable: (f) => f.armed !== false && !f.droneStage,
      dispose: (f) => {
        f.ragdoll?.dispose();
        f.ragdoll = null;
        shellOff(f);
        this.scene.remove(f.group);
        f.dispose();
      },
    });
  }

  /**
   * The figures of the people of an area you are walking into built ahead, hidden, a few ms a frame (render/view.js
   * prepareWorld; WP-ISLEFRAMES, ENG-122): one of each kind (pool key) for each of its people up to
   * src/files/rules/isleFrames.json figures.ahead, less those the pool keeps; at the crossing the figures of the area
   * left are given back too (crossTo). Only once the figures are loaded (useOperator) and their pool is made.
   * → whether all of them are there.
   */
  prepareFigures(world, ms = ISLE.figures.ms) {
    if (!this.op || !this.pool || !world?.enemies?.length) return true;
    const P = this.pool;
    const keys = world.enemies.filter((e) => !e.dead).slice(0, ISLE.figures.ahead).map((e) => P.loadoutOf(e));
    // (the bare body's: only once its assets are in)
    return P.prepare(bareAssets() ? keys : keys.filter((k) => k !== 'bare:unarmed'), ms);
  }

  updatePeople(world, time, list, dt) {
    // who has a figure; those still waiting for theirs drawn as the far crowd is (render/crowdFigures.js),
    // and so are the people of a city or a crowd beyond FIGURE_FAR (their figures given back)
    const cam = lod.cam;
    const dist = cam ? (e) => Math.hypot(e.p[0] - cam[0], e.p[1] - cam[1], e.p[2] - cam[2]) : null;
    // (a rider whose mount is not drawn (its body's file still coming, hidden): not drawn either, not riding the air;
    // render/animals.js a.drawn, FEAT-278)
    const split = splitFar(list, dist, (this.fullOnes ??= new WeakSet()));
    const unmounted = (e) => !(e.mount && !e.dead && e.mount.drawn === false);
    const full = split.full.filter(unmounted), far = split.far.filter(unmounted);
    // (the bare body's assets not loaded yet: those who wear it wait, drawn as the far crowd is)
    const bareA = full.some((e) => e.body === 'bare') ? bareAssets() : null;
    const notYet = bareA ? [] : full.filter((e) => e.body === 'bare');
    // (a new figure dressed as he is built, within the frame's budget for building: WP-FANTASYLOAD)
    const { waiting } = this.pool.assign(notYet.length ? full.filter((e) => e.body !== 'bare') : full, dist, (f, e) => this.dressOperator(f, e, world));
    waiting.push(...notYet);
    // (a figure shown only once dressed: his garments, his kit's objects, his hair in; till then his stand-in, FEAT-313)
    const wall = typeof performance !== 'undefined' ? performance.now() / 1000 : time;
    list.forEach((e, k) => {
      const f = this.pool.of(e);
      if (!f) return;
      this.driveOperator(f, e, world, time, dt, k);
      // (his shell, a picture's: put on the figure once built, posed as it each frame; till then his stand-in, WP-SHELLWORLD)
      if (f.shellKey) {
        shellOn(f, e);
        if (f.group.visible) shellStep(f, dt, dist ? dist(e) : 0);
      }
      if (f.group.visible && (dressGate(f, wall) || (f.shellKey && shellWaits(f, wall)))) {
        f.group.visible = false;
        waiting.push(e);
      }
      // the mud on him (sim/mud.js): boots, legs, body, how wet (when the weather on him is not yet
      // stepped: then his masks are its, render/bodyWeatherFx.js, the mud by the ground's surface among them)
      const u = f.mat?.userData.uMud;
      if (u && !e.bw && (e.mud || u.value[0] + u.value[1] + u.value[2] > 0)) {
        // (through his skin's weather masks, operator/sculptLayers.js: the coarse uniform and its regions)
        (f.wx ??= skinMasks(f)).mud(e.mud ?? { boots: 0, legs: 0, body: 0, wet: 1 });
      }
    });
    // (FEAT-365 WP-LIGHTPAINT2: the Rig's VFX set for Play and films on these men, at a bone or the tip of the 📦 object
    // in his hand, their light trails: rig/vfxWorld.js; none set: nothing made)
    stepWorldVfx(this.scene, list, (e) => this.pool.of(e), dt, { cam });
    // (FEAT-316: a Rig bench clip played on a placed object, rig/benchPlayWorld.js: on by dt, its objects drawn in their hands)
    if (world.benchPlays?.length) stepWorldBenchPlays(world, dt);
    this.benchDraw?.sweep();
    this.standIns(far.length ? waiting.concat(far) : waiting, time);
    // the climbers' planned routes and their ghosts (🧗 Routes: render/climbRoute.js)
    if (climbRouteView.on || this.routes) (this.routes ??= new ClimbRouteView(this.scene)).update(world, (e) => this.pool.of(e));
    // a mug, a plate in their hands (src/world/transport/sea/ashore.js e.handProp: at the bar, at table, at the fire)
    this.drawHandProps(list);
    // weapon lights and hand torches: the pool's few spot lights to the ones that matter most
    this.flashPool.update(list.map((e) => {
      const f = this.pool.of(e);
      const s = f && f.group.visible && !e.dead ? f.lightSource() : null;
      if (s) s.key = f;
      return s;
    }), world);
    this.physics.step(dt);
    // (the dead in a gravity or time zone: they float, or are pulled its way, at its rate: sim/timeZones.js)
    if (this.ragWorld && (this.opWorld?.gravityZones || this.opWorld?.timeZones)) zonePhysics(this.ragWorld, this.opWorld);
    this.ragWorld?.step(dt);
    // the squads: routes, trails, tags, signals, threats; radio traffic
    const threats = [...new Set(list.filter((e) => e.squad && e.aimAt).map((e) => e.aimAt))];
    this.viz.update(list, threats, time);
    for (const ev of cursor(this, 'enemies', { from: 'now' }).read(world)) {
      // (no radio voices in a place of a time before radio: world.era, the 1780s docks)
      // (each in his own voice, audio/voice.js: ev.voice; a shout as loud as he is near: the speech has no 3D)
      if (ev.type === 'radio') !(world.era < 1900) && radioSay(ev.name, { reply: ev.kind === 'reply', voice: ev.voice ?? null });
      else if (ev.type === 'shout' && ev.name !== 'enemy') shoutSay(ev.name, { voice: ev.voice ?? null, volume: ev.by === 'you' || !cam || !ev.pos ? 1 : speechVolumeAt(Math.hypot(ev.pos[0] - cam[0], ev.pos[1] - cam[1], ev.pos[2] - cam[2]), 6) });
      // (a word said ashore, src/world/transport/sea/ashore.js: heard when near and nobody else is speaking)
      else if (ev.type === 'say' && ev.voice && ev.text && cam && ev.pos && Math.hypot(ev.pos[0] - cam[0], ev.pos[2] - cam[2]) < 10) voiceSay(ev.text, ev.voice, { now: false, idle: true, volume: speechVolumeAt(Math.hypot(ev.pos[0] - cam[0], ev.pos[2] - cam[2]), 3) });
      // (a group's cue rule fired (ai/groups.js behaviour.cues, fired in the preview and in Play):
      // a sound clip id, a vocal, or a line said in the member's own voice)
      else if (ev.type === 'groupCue' && ev.cue && ev.by) {
        const c = ev.cue;
        if (c.kind === 'vocal') playVocal(c.id, voiceOf(ev.by), null);
        else if (c.kind === 'speech' && c.text) voiceSay(c.text, voiceOf(ev.by), { idle: true });
        else if (c.kind === 'sound') { /* a sound clip rule (a CUE_SOUNDS id): the event stands for the world sound system; no clip is played from here */ }
      }
      // (his mouth and face with the sound he makes, PLAN3 ET: a vocal sound or a line said in his voice, at the close rung)
      if (ev.voice && ev.pos) this.voiceToFace(ev, list);
      if (ev.type === 'explosion') this.ragWorld?.explosion(ev.pos, { energy: ev.energy, radius: (ev.radius ?? 2) * 1.5 }); // (the dead are thrown too)
      else if (ev.type === 'flashbang') {
        // the flash: a blinding light for an instant, then the bang
        this.flashLight.position.set(ev.pos[0], ev.pos[1] + 0.3, ev.pos[2]);
        this.flashUntil = time + 0.18;
        flashBang();
      }
    }
    this.flashLight.intensity = time < (this.flashUntil ?? 0) ? 4000 : 0;
  }

  /** A new full figure (the costly part: render/figurePool.js keeps it within a budget). */
  buildOperator(loadout) {
    // (a man whose body is a picture's shell: the figure his loadout's, his shell put on it, render/shellFigure.js)
    const shellKey = loadout.startsWith('shell:') ? loadout : null;
    if (shellKey) loadout = loadout.slice(loadout.lastIndexOf('|') + 1);
    const bare = loadout === 'bare:unarmed';
    const A = bare ? bareAssets() : this.op;
    const f = new OperatorFigure(A, { zones: false, loadout: bare ? 'unarmed' : loadout, near: true });
    f.autoFlash = false;
    if (bare) {
      stripKit(f, A);
      f.poolKey = loadout; // (the pool's key: given back, it goes to the next one of the bare body)
    }
    if (shellKey) f.shellKey = f.poolKey = shellKey;
    prepareLod(f);
    // (behind a wall or a hill he is left out of the eye's draws: render/culling.js; a sphere round his hips, whatever his pose)
    // (his body and what he wears and holds: the `person` under his group; his drone, his rope, what he threw are not his)
    f.lodPerson = f.group.children.find((c) => c.name === 'person') ?? null;
    if (f.lodPerson) occludee(f.lodPerson, { anchor: f.bones?.hips ?? null, center: [0, 0.95, 0], radius: FIGURE_REACH, kind: 'figure', upkeep: () => cullNewParts(f) });
    this.scene.add(f.group);
    return f;
  }

  /**
   * Those whose figure is not built yet: the instanced low-poly human (render/crowdFigures.js),
   * in their outfit's colours, walking or standing, until it is.
   */
  /**
   * A sound of his on his face (PLAN3 ET: the mouth by the voice, audio/voice.js): an event with his
   * voice (ev.voice, at his face: ev.pos) — a vocal sound (vocalFor: a shout, a scream, pain, a cough…) or a line said
   * ('say', its text) — goes to the figure of the man whose voice it is, nearest the sound, if his face is alive (the
   * ladder's close rung: faceLevel 2). Its length the synthesiser's for that sound (vocalRecipe).
   */
  voiceToFace(ev, list) {
    const kind = ev.type === 'say' ? null : vocalFor(ev);
    if (!kind && !(ev.type === 'say' && ev.text)) return;
    let best = null, bd = 1.5;
    for (const e of list) {
      if (!e.p || e.dead) continue;
      const d = Math.hypot(e.p[0] - ev.pos[0], e.p[2] - ev.pos[2]);
      if (d < bd) (bd = d), (best = e);
    }
    const f = best ? this.pool.of(best) : null;
    if (!f || f.faceLevel !== 2 || !f.face || voiceOf(best) !== ev.voice) return;
    if (kind) f.face.vocal(kind, recipeDur(vocalRecipe(kind, () => 0.5)), ev.voice);
    else f.say({ text: ev.text }, null, ev.voice);
  }
  /**
   * What people hold in their hands (e.handProp: 'mug' | 'plate' | 'both', src/world/transport/sea/ashore.js):
   * a pewter mug in the right hand, a wooden plate in the left; at the figure's hand bones when it
   * has a figure, else where the stand-in's hands are for the clip (seated at table, at the bar, on
   * the ground by the fire). Two instanced meshes.
   */
  drawHandProps(list) {
    if (!this.handProps) {
      const mug = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.042, 0.038, 0.11, 10).translate(0, 0.035, 0), mat('aluminium', { color: 0x8d8a84, rough: 0.45, metal: 0.55, dirt: 0.2 }), 64);
      const plate = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.11, 0.08, 0.018, 14), mat('woodDark', { color: 0x8a6a46, rough: 0.8, maps: false }), 64);
      for (const m of [mug, plate]) {
        m.count = 0;
        m.castShadow = true;
        cullDynamic(m);
        m.name = 'handProps';
        this.scene.add(m);
      }
      this.handProps = { mug, plate, M: new THREE.Matrix4(), v: new THREE.Vector3(), q: new THREE.Quaternion(), one: new THREE.Vector3(1, 1, 1) };
    }
    const H = this.handProps;
    let nm = 0, np = 0;
    // (the stand-in's hands for a clip: [right, up, forward] from his feet)
    const HAND = { drinkSit: [0.17, 1.12, 0.3], eatSit: [0.16, 0.84, 0.36], talkSit: [0.2, 0.82, 0.32], drinkBar: [0.2, 1.38, 0.28], talk: [0.2, 1.05, 0.25], eatGround: [0.14, 0.62, 0.34], sitGround: [0.16, 0.5, 0.3], warmHands: [0.15, 0.6, 0.42] };
    const at = (e, side, bone) => {
      const f = this.pool?.of(e);
      const B = f?.group.visible ? f.bones?.[bone] : null;
      if (B) return B.getWorldPosition(H.v);
      const o = HAND[e.anim] ?? [0.2, 0.95, 0.25];
      const yw = e.yaw ?? 0, c = Math.cos(yw), s = Math.sin(yw);
      const rx = side * o[0];
      return H.v.set(e.p[0] + s * o[2] - c * rx, e.p[1] + o[1], e.p[2] + c * o[2] + s * rx);
    };
    for (const e of list) {
      const k = e.handProp;
      if (!k || e.dead || e.devoured) continue;
      if ((k === 'mug' || k === 'both') && nm < 64) {
        at(e, 1, 'handR');
        H.q.setFromAxisAngle(_Yax, e.yaw ?? 0);
        H.mug.setMatrixAt(nm++, H.M.compose(H.v, H.q, H.one));
      }
      if ((k === 'plate' || k === 'both') && np < 64) {
        at(e, -1, 'handL');
        H.q.setFromAxisAngle(_Yax, e.yaw ?? 0);
        H.plate.setMatrixAt(np++, H.M.compose(H.v, H.q, H.one));
      }
    }
    H.mug.count = nm;
    H.plate.count = np;
    H.mug.instanceMatrix.needsUpdate = true;
    H.plate.instanceMatrix.needsUpdate = true;
  }

  standIns(list, time) {
    if (!list.length && !this.crowd) return;
    if (!this.crowd) {
      this.crowd = new CrowdFigures(256);
      this.scene.add(this.crowd.mesh);
    }
    const C = this.crowd;
    const looks = (this.standInLooks ??= new WeakMap());
    C.begin();
    for (const e of list) {
      if (e.devoured || e.held) continue;
      let look = looks.get(e);
      if (!look) looks.set(e, (look = figureLook(farDressOf(e, this.opWorld))));
      // (in bed: lying along it, his hips where his root is; sitting: down on the seat's height)
      const rest = restPose(e, time);
      const yw = e.yaw ?? 0;
      const seed = seedOf(e.name ?? e.id);
      // a body the sim throws as a ragdoll (sim/bodyRagdoll.js), or flung as a point body (its tilt: sim/flung.js): lying along his torso where it is
      const B = e.body?.bones ?? pointBones(e);
      if (B) {
        C.add(B.hips.p[0], B.hips.p[1], B.hips.p[2], yw, look, { quat: B.spine.q, pivot: CROWD_FIG.hip, seed });
        continue;
      }
      // on a motorcycle or a bicycle: astride it, turned with it (his hips on the saddle, the legs down
      // either side to the pegs or pedals, the hands forward to the bars): not standing on it
      const bk = bikeStandIn(e);
      if (bk) {
        C.add(bk.hip[0], bk.hip[1], bk.hip[2], yw, look, { astride: bk.thigh, pedal: bk.pedal, quat: bk.quat, pivot: CROWD_FIG.hip, seed });
        continue;
      }
      // in a car's seat or getting into it: sitting, leaning back against the seat back
      // astride a saddle: his hips on it, his legs apart down either side to its stirrups (FEAT-321: seated, his legs went
      // together through the horse); in a howdah: seated in it
      const ms = mountStandIn(e);
      if (ms) {
        C.add(ms.hip[0], ms.hip[1], ms.hip[2], yw, look, { astride: ms.thigh, splay: ms.splay, quat: ms.quat, pivot: CROWD_FIG.hip, seed });
        continue;
      }
      if (e.mount && !e.dead) {
        C.add(e.p[0], e.p[1] + 0.05, e.p[2], yw, look, { sit: 1, lean: 0.05, seed });
        continue;
      }
      const car = carRest(e);
      if (car) {
        C.add(e.p[0], e.p[1], e.p[2], yw, look, { sit: car.k, lean: car.lean + 0.05 * car.k, seed });
        continue;
      }
      const px = rest === 'lie' ? e.p[0] + Math.sin(yw) * 0.9 : e.p[0], pz = rest === 'lie' ? e.p[2] + Math.cos(yw) * 0.9 : e.p[2];
      // (sitting: the hips on the seat, SIT_HIPS over his root; on the rock: reaching for the holds)
      // (a custom clip, ai/customAnims.js: the stand-in shows its group's built-in pose: a moving one walks)
      const fb = CUSTOM[e.anim] ? fallbackClip(e.anim) : null;
      C.add(px, e.p[1], pz, yw, look, {
        speed: (e.moving || fb === 'walk') && !rest ? Math.max(1, e.speed ?? 1.4) : 0, run: e.state === 'flee', down: !!e.dead || rest === 'lie', seed,
        pose: rest === 'sit' ? 'sit' : e.onRock && !e.dead && !e.limp ? 'climb' : null,
      });
    }
    C.end(time);
  }

  /**
   * His looks, what he carries and his body put on his figure (the costly part of a figure's first frame: his body baked, his
   * hair, hands and garments made; WP-FANTASYLOAD): from driveOperator each frame (nothing done once they are his), and once
   * as he is given a new figure, within the pool's budget for the frame (render/figurePool.js assign's first), so a scene's
   * people are dressed a few a frame, not all of them in its first frame. → { cast } (the scene's dress, as dressOf gives it, or null).
   */
  dressOperator(f, e, world) {
    // his looks as designed (ai/agents.js): clothing, skin, hair, tattoos; none of
    // his own, his side's colour over the camouflage (ai/friendlyFire.js teamLooks: blue, red, green)
    // (a soldier only: a knight's tabard, a magician's robe, a resident's clothes keep their own)
    // (no looks, outfit or archetype of his own and no soldier: dressed as the scene casts him, render/people.js dressOf)
    const D = dressOf(e, world);
    const cast = D.source === 'civilian' || D.source === 'seaman' ? D : null;
    const own = cast ? cast.looks : (e.squad || e.side) && !e.outfit && (e.archetype ?? 'soldier') === 'soldier' ? teamLooks(e) : e.looks;
    // (a soldier without clothes of his own: built from scratch, his sculpt's clothes by patterns under his own or his side's looks, render/people.js dressOf)
    const looks0 = !cast && D.source === 'soldier' && D.looks?.cloth && !own?.cloth ? sculptedOver(D, own) : own;
    // (a man whose body is a picture's shell: his garments are the shell's, none on the figure under it, WP-SHELLWORLD)
    const looks = f.shellKey ? shellLooks(looks0) : looks0;
    if (f.looksOf !== looks) {
      f.looksOf = looks;
      // (his face his own: seeded by who he is, garment.js faceOf; WP-PERSON2: a person by default, of his own body's sex where
      // he has one, sim/personLooks.js)
      f.setLooks?.(looks ? { seed: e.id ?? e.name, ...(e.body && !looks.sex ? { sex: bodySex(e.body) } : {}), ...looks } : null);
    }
    // what he carries of the 📦 Objects library, as designed in the Rig (objects/carry.js: on its socket, his grip)
    if (f.bones && f.carryOf !== (e.props ?? null) && (e.props || f.carried?.length)) carryOn(f, e.props ?? null);
    // his body as designed (sim/body.js: his skeleton's proportions; a pooled figure takes each man's); none of his own: his
    // seed's person's, one of a few classes (FEAT-349 WP-PERSONBODY, sim/personLooks.js agentBodyOf: the same object for the
    // same class, so setBody runs once a man, never a frame)
    // (WP-HANDSPLIT: a body of only his hands' anatomy: his person's with those hands, sim/body.js withHands)
    // (a man whose body is a picture's shell: the figure under it the average man's, the shell's own proportions put on
    // it by its bones' turns, render/shellFigure.js)
    const body = f.shellKey ? null : ownBody(e.body) ?? withHands(seededBody(e, looks), e.body?.hands, e.body?.headSkin);
    if (f.bodyOf !== body) {
      f.bodyOf = body;
      f.setBody?.(body);
    }
    return { cast };
  }

  driveOperator(f, e, world, time, dt, k) {
    const g = f.group;
    // a vault, climb or drop under way: its feet fitted to the obstacle's height (operator/rig.js fitParkour)
    f.pkFit = e.trav && !e.trav.roll && e.trav.geo ? e.trav : null;
    // a wall move under way (a course's runner, a squad's man on a wall link): his hands and feet on the wall (operator/rig.js fitWall)
    f.wallFit = e.wallMove ?? null;
    // the ground under his feet (a slope, a step, a kerb: operator/groundIK.js, AAA-23; near only, by his level of detail)
    f.groundProbe = groundProbeOf(world);
    // what his hands are on (a bar top, a door he pushes open: sim/handContacts.js; his hands reach it: operator/handReach.js)
    f.handTouch = liveTouch(e, world.time ?? time);
    const { cast } = this.dressOperator(f, e, world);
    adjustFigure(f, e);
    g.visible = !e.devoured;
    if (e.devoured) return;
    g.position.set(e.p[0], e.p[1], e.p[2]);
    g.rotation.set(0, e.yaw ?? 0, 0);
    tiltAboard(g, e); // (aboard a helicopter: with its pitch and roll)
    tiltAfloat(g, e, f, dt); // (afloat in a gravity zone: tumbling slowly, sim/zoneBodies.js)
    if ((e.stains?.length ?? 0) > (f.stainsSeen ?? 0)) {
      f.stainsSeen = e.stains.length;
      f.hitFlash();
    }
    // a hand that cannot hold the rifle drops it
    if (e.canFire === false && f.armed && !e.dead) f.detach('rifle', this.physics, this.scene);
    if ((e.flashUntil ?? -1) > (world.time ?? 0)) f.muzzle(0.05);
    // how fast they really go (for the step rate)
    const sp = f.prev ? Math.hypot(e.p[0] - f.prev[0], e.p[2] - f.prev[2]) / Math.max(dt, 1e-3) : 0;
    // up or down (stairs, a slope): how fast he rises against how fast he goes
    const slope = f.prev ? (e.p[1] - f.prev[1]) / Math.max(dt, 1e-3) / Math.max(0.3, sp) : 0;
    f.slope = (f.slope ?? 0) + (slope - (f.slope ?? 0)) * Math.min(1, dt * 6);
    f.prev = e.p.slice();
    f.speed = (f.speed ?? 0) * 0.8 + sp * 0.2;
    let name;
    // (a blade through his clothes since the last frame: sim/clothCut.js bladeStroke → his garments' nets and meshes)
    if (e.clothCutN && e.clothCutN !== f.clothCutN) applyClothCuts(f, e);
    const sq = e.squad && !e.guardCtl; // the squad AI animates it (a guard on patrol: the guard AI)
    // off the bike he rode since the last frame, slowly and on his feet: he gets off it (render/riderIK.js)
    if (f.rodeOn && !e.onBike && !e.bikeVault) {
      const c = f.rodeOn;
      f.rodeOn = null;
      if (!e.dead && !e.ejected && !e.thrown && !e.body && !c.bk?.fallen && Math.abs(c.u ?? 0) < 3 && Math.hypot(c.x - e.p[0], c.z - e.p[2]) < 2.5) f.offBike = { c, t: 0 };
    }
    if (f.offBike && f.offBike.t >= DISMOUNT_T) f.offBike = null;
    f.rideIK = null; // (set again below while he rides or gets off)
    if (e.held) {
      // seized by the dragon: held crosswise in its jaws, flailing
      g.rotation.set(-(e.heldPitch ?? 0), (e.heldYaw ?? 0) + Math.PI / 2, Math.PI / 2, 'YXZ');
      g.position.set(e.p[0], e.p[1], e.p[2]).add(new THREE.Vector3(0, -0.95, 0).applyEuler(g.rotation));
      name = e.dead ? 'die' : 'swim'; // (struggling; limp once dead)
    } else if (e.dead) name = 'die';
    // afloat in a gravity zone (sim/zoneBodies.js): treading the air as he drifts, pulling himself along a hold
    else if (e.zoneFloat && !sq) name = e.zoneFloat.hold ? 'swim' : 'treadWater';
    else if ((e.heliCrew != null || e.climber || e.actor || e.throwPair || e.fightPair || e.wallRunner || e.clothWalk || e.catapultCrew || e.actTask) && e.guardCtl && e.anim) {
      // aboard a helicopter or on its cable (ai/helicopter.js): seated, at the door gun, kneeling in the door, roping
      name = e.anim;
      if (!f.A?.clips?.[name]) name = { kneelAim: 'crouchAim', kneelShoot: 'crouchShoot' }[name] ?? name; // (a figure without the kneeling clips)
    }
    // at a cloth in his way (sim/clothCut.js): his hand drawing it aside as he walks, his blade slitting a tent's wall
    else if (e.clothAct && e.clothClip && f.A?.clips?.[e.clothClip.clip]) name = e.clothClip.clip;
    // through a door by its handle (sim/doorWalk.js, FEAT-456): its clip, pushed, pulled, slid, closed behind him
    else if (e.doorWalk && e.anim && f.A?.clips?.[e.anim]) name = e.anim;
    else if (sq) name = e.anim ?? 'crouchAim';
    // (alight, his own body's run and stop-drop-roll: sim/bodyHarm.js e.bodyCtl)
    else if (e.bodyCtl && e.anim && f.A?.clips?.[e.anim]) name = e.anim;
    else if (e.trav?.roll) name = e.trav.kind; // a combat roll (ai/evade.js), the guard AI's or the dragon's snatch's
    else if (e.crawling) name = 'crawl';
    else if (e.state === 'lure') name = 'crouch';
    else if (e.aiming) name = (e.flashUntil ?? -1) > (world.time ?? 0) - 0.4 ? 'shoot' : 'aim';
    else if (e.moving && f.slope > 0.3) name = 'stairsUp';
    else if (e.moving && f.slope < -1.0) name = 'slide';
    else if (e.moving && f.slope < -0.3) name = 'stairsDown';
    // (FEAT-360: stepping round on the spot to face what he looks at past his reach: sim/neckTurn.js stepRound)
    else if (e.stepTurn && f.A?.clips?.walk) name = 'walk';
    else if (e.moving) name = e.state === 'flee' || e.state === 'retreat' || e.urgent ? 'run' : e.state === 'investigate' ? 'aimWalk' : PACE[e.pace]?.anim ?? 'walk';
    else name = e.state === 'investigate' ? 'aim' : e.holdStance ?? 'idle'; // (a drawn patrol's pace and stops: ai/patrol.js)
    // on a rock face (ai/climbAI.js): a still body under the IK that puts his hands and feet on the holds
    if (e.onRock) name = 'idle';
    // on a rope (ai/rope.js): the figure's rope runs from its anchor to its end (rappelling, fast-roping)
    if (e.rope && e.rope.kind !== 'zipline') [f.ropeTop, f.ropeTail] = e.rope.rope.line ? ropeDrawEnds(e, e.rope.rope) : ropeEnds(e.rope.rope);
    else f.ropeTop = f.ropeTail = null;
    // a man of a formation (sim/formations.js): his shield and pike where his stance holds them (operator/rig.js DRILL_HOLD)
    if (e.drill && f.setDrillStance) f.setDrillStance(e.dead ? 'shieldRest' : name);
    if (e.previewAnim && !e.dead) {
      // the editor's animation overlay (rig/animations.js): the clip asked for, again each time it is asked
      name = e.previewAnim;
      if (f.shown !== name || f.previewT !== e.previewT) {
        f.previewT = e.previewT;
        f.play(name, { restart: true, fade: 0.15 });
      }
      f.setPhase(null);
      f.setAim(null);
    } else if ((e.boarding || e.alighting) && !e.dead) {
      // (getting out: sim/occupants.js exitSequence, the carExit clip held at its phase)
      // getting into a car (sim/occupants.js): walking to its door, then its clips held at their phase
      name = e.anim ?? 'walk';
      if (f.shown !== name) f.play(name, { fade: 0.15 });
      f.setPhase(name === 'walk' ? null : e.animPhase ?? null);
      if (name === 'walk') f.setSpeed(1);
      f.setAim(null);
    } else if (carSeated(e)) {
      // in his car seat (sim/cars.js placeAboard): the driver's hands on the wheel at its angle, the
      // others seated, whatever AI he is under (a guard who walked up and got in has no squad clip:
      // without this he stood up in his seat, his head out through the roof)
      name = e.anim;
      if (f.shown !== name) f.play(name, { fade: 0.2 });
      f.setPhase(e.animPhase ?? null);
      f.setAim(null);
      // (turned with the car, its pitch and roll too: as render/cars.js poses the seated)
      const c = e.inCar;
      // (a tank commander in his hatch: turned with the turret, ai/tankCrew.js)
      const turn = e.anim === 'tankHatch' ? c.td?.turret ?? 0 : 0;
      g.quaternion.setFromEuler(_carE.set(c.roll ?? 0, c.yaw ?? 0, c.pitch ?? 0, 'YZX')).multiply(_tiltQ.setFromAxisAngle(_Y, Math.PI / 2 + turn));
    } else if (e.mount && !e.dead) {
      // on a horse, in a howdah (sim/mounts.js puts him there): his clip (riding, a lance couched, a cut; standing, aiming)
      name = e.anim ?? 'horseRide';
      if (!f.A?.clips?.[name]) name = 'idle';
      if (f.shown !== name) f.play(name, { fade: 0.2 });
      f.setPhase(null);
      f.setAim(null);
      // astride a saddle (FEAT-321): his hips over it, his feet in its stirrups either side, his knees out round its
      // barrel, by the mount's rig (sim/mounts.js astrideOn), whatever his body and clip
      const S = astrideOn(e.mount, e);
      f.rideIK = S ? mountIK(f, S) : null;
    } else if ((e.bikeVault || (e.onBike && (!sq || e.onBike.seats?.some((s) => s.who === e)))) && !e.dead && !e.ejected) {
      // on a motorcycle or a bicycle (sim/cars.js placeAboard: tilted with it by e.frame), or vaulting onto
      // one (ai/riding.js): its clip at its phase, and his hips, hands and feet put on its saddle, grips,
      // pegs or pedals over it (render/riderIK.js: whatever his body, however it leans and steers)
      name = (e.bikeVault ? e.anim : e.bikeAnim ?? e.anim) ?? 'bikeRide';
      if (ONCE[name] ? e.animT !== f.animT || f.shown !== name : f.shown !== name) {
        f.animT = e.animT;
        f.play(name, { restart: !!ONCE[name], fade: 0.2 });
      }
      const phase = ONCE[name] ? null : (e.bikeVault ? e.animPhase : e.bikePhase ?? e.animPhase) ?? null;
      f.setPhase(phase);
      f.setAim(null);
      const c = e.bikeVault?.c ?? e.onBike;
      const s = c?.seats?.find((q) => q.who === e) ?? c?.seats?.find((q) => q.drive);
      f.rideIK = c && s ? riderIK(f, c, s, { anim: name, phase }, dt) : null;
      f.rodeOn = e.bikeVault ? null : c;
      f.offBike = null;
    } else if (f.offBike && f.offBike.t < DISMOUNT_T && !e.dead && !e.held && !e.ejected && !e.thrown && !e.body && !e.mount && !e.inCar) {
      // getting off (render/riderIK.js dismountPose): the mount clip back, from the saddle down beside it
      const O = f.offBike;
      O.t += dt;
      const D = dismountPose(O.c, e, Math.min(1, O.t / DISMOUNT_T));
      g.position.set(D.p[0], D.p[1], D.p[2]);
      g.quaternion.copy(D.q);
      name = 'bikeMount';
      if (f.shown !== name) f.play(name, { fade: 0.15 });
      f.setPhase(D.phase);
      f.setAim(null);
      const s = O.c.seats?.find((q) => q.drive) ?? O.c.seats?.[0];
      f.rideIK = s ? riderIK(f, O.c, s, { anim: 'bikeMount', phase: D.phase }, dt) : null;
    } else if (e.rope && !e.dead) {
      // posed by the rope module, whoever's AI he belongs to (a guard too): its clip, looped or once
      name = e.anim ?? 'idle';
      if (ONCE[name] ? e.animT !== f.animT : f.shown !== name) {
        f.animT = e.animT;
        f.play(name, { restart: !!ONCE[name], fade: 0.15 });
      }
      if (MOVING[name]) f.setSpeed(Math.max(0.5, Math.min(1.8, (e.speed ?? 1) / MOVING[name])));
      f.setAim(null); // (no twist towards a target: both hands on the rope)
    } else if (sq && !e.held) {
      // the squad AI's member: clip, weapon switches, reload speed, armour (operator/drive.js)
      driveFromAI(f, e, (f.aiState ??= {}));
    } else if (!sq && e.trav?.roll && !e.dead && !e.held) {
      if (f.rollT !== e.animT) {
        f.rollT = e.animT;
        f.play(name, { restart: true, fade: 0.12, speed: f.A.clips[name].duration / e.trav.dur });
      }
    } else if (ONCE[f.shown] && f.shown !== 'die' && f.current?.isRunning() && !((sq || e.fightPair || e.wallRunner) && ONCE[name] && e.animT !== f.animT) && !e.dead) {
      // let a draw, a throw or a radio call finish
    } else if (e.wallRunner && ONCE[name] && e.animT !== f.animT) {
      // (a course's runner, sim/wallMoves.js: his wall move's clip over the time the move takes him)
      f.animT = e.animT;
      f.play(name, { restart: true, fade: 0.1, speed: e.animDur > 0 ? f.A.clips[name].duration / e.animDur : 1 });
    } else if ((sq || e.fightPair) && ONCE[name] && e.animT !== f.animT) {
      // (a squad's man, a fight pair's: each move he starts played from its start, one after another: sim/closeCombat.js)
      f.animT = e.animT;
      if (name === 'deployDrone') f.deployDrone();
      else f.play(name, { restart: true, fade: 0.15 });
    } else if (!ONCE[name] || f.shown !== name) f.play(name);
    // (a fight pair's move: its clip at its own pace, not held still as a walk is when he stands: the walk's state stays set under it)
    if (e.fightPair && !sq && !MOVING[f.shown]) f.setSpeed(1);
    else if (MOVING[f.state] && !sq) {
      const moving = sq ? e.moving : sp > 0.05 || e.moving;
      // (FEAT-360: stepping round on the spot: the walk's steps, slow)
      f.setSpeed(moving ? Math.max(0.5, Math.min(1.8, (sq ? e.speed : f.speed) / MOVING[f.state])) : e.stepTurn && !sq ? 0.6 : 0.001);
    }
    // (afloat: the arms and legs drift slowly, as in water but slower: nothing to push against)
    if (e.zoneFloat && !sq && !e.dead && f.shown === 'treadWater') f.setSpeed(0.55);
    if (!sq) f.setAim(null);
    // the weapon light (ai/flashlight.js: e.lightSrc 'weapon'); the hand torch is the figure's left hand (drive.js);
    // a rope coil on the pack while he carries one (ai/ropeTeam.js m.ropes: gone once lowered, in his hands as he throws it)
    // the loadout the scene gave him (ai/loadout.js: pack, helmet and night vision, radio, armour, grenades...), drawn once
    const kit = cast ? cast.kit : e.kitGiven ? e.kit : null;
    if (kit && f.kitShown !== kit && f.setLoadout) {
      f.kitShown = kit;
      f.setLoadout(kit);
      f.outfitShown = null;
    }
    // a shot off his crossbow's string (ai/soldier.js m.loosedAt): it snaps forward and is spanned again
    // (operator/crossbowRig.js); one before the figure was made is not shown
    const seen = f.loosedSeen;
    f.loosedSeen = e.loosedAt ?? null;
    if (seen !== undefined && e.loosedAt != null && seen !== e.loosedAt) f.loose?.();
    // what he is deployed as (ai/archetypes.js): his outfit over the sculpt (after the kit: it takes the soldier's off)
    // (one's own: a city's resident in his clothes' colour, e.outfit)
    const outfitKey = cast ? cast.outfit : e.outfit ?? (e.archetype ?? 'soldier') + (e.looks?.garment && e.looks.garment !== 'none' ? ':' + e.looks.garment + e.looks.garmentColour : '');
    if (f.setOutfit && f.outfitShown !== outfitKey) {
      f.outfitShown = outfitKey;
      // (his looks' clothing colour, set above, stays over it: OperatorFigure.setOutfit)
      // (a period garment of his looks, as designed in the Rig, in place of his archetype's: ai/agents.js outfitFor)
      f.setOutfit(cast ? cast.outfit : e.outfit ?? outfitFor(archetypeOf(e).outfit, e.looks));
    }
    // a civilian's hands are empty (not up for a fight)
    if (e.civilian && f.weapon === 'fists') f.weapon = 'none';
    // (FEAT-495, WP-GOWN3: and he rests and walks calm, his arms at his sides: operator/rig.js calmNow; never a soldier)
    if (e.civilian) f.calm = true;
    showHeld(f, e); // (a knife or a pistol the close-combat code has him hold: render/closeCombat.js)
    f.setGear({ thermal: !!e.thermal, light: e.lightSrc !== undefined ? !!e.lightOn && e.lightSrc === 'weapon' : !!e.light, rope: carriesCoil(e), mask: !!e.maskOn });
    if (e.aimAt) f.droneTarget = new THREE.Vector3(e.aimAt[0], e.aimAt[1], e.aimAt[2]);
    f.droneGoal = e.droneGoal ? new THREE.Vector3(e.droneGoal[0], e.droneGoal[1], e.droneGoal[2]) : null;
    // (his drone in the air, where it is, for a camera to follow: cinema/followCam.js; in the world's frame, his figure's parent's)
    if (f.droneFly && f.drone?.parent && f.group.parent) e.droneP = f.group.parent.worldToLocal(f.drone.getWorldPosition(new THREE.Vector3())).toArray();
    else if (e.droneP) e.droneP = null;
    // what is fitted to his weapon (ai/attachments.js: a scope, a suppressor, a launcher), drawn on it
    if (e.kit?.attach && f.parts?.rifle) {
      const key = f.primaryKind + JSON.stringify(e.kit.attach);
      if (f.attachKey !== key) {
        f.attachKey = key;
        attachToFigure(f, e.kit.attach, f.primaryKind);
      }
    }
    // in the x-ray or the echo (render/anatomyVision.js): his kit see-through, graded by density, not dark
    // slabs over his bones; dressed again when what he wears or carries changes, given back at 'off'
    const vk = VISION.mode === 'off' ? 'off' : `${VISION.mode}|${f.outfitShown}|${f.kitShown}|${f.attachKey}|${f.weapon}|${f.sword?.uuid ?? ''}`;
    if (f.visionKit && vk !== (f.visionKey ?? 'off')) {
      f.visionKey = vk;
      f.visionKit(VISION.mode);
    }
    // the level of detail: the animation less often further off (the time it skipped made up)
    // (in a time zone his clips run at its rate: sim/timeZones.js e.timeRate; still in stasis)
    f.lodDt += e.timeRate === undefined ? dt : dt * e.timeRate;
    // climbing: his hands and feet where ai/climbAI.js put them, his chest towards his hands
    // on a bike: his hips, hands and feet on its saddle, grips and pegs or pedals (render/riderIK.js)
    // (near the camera his grips and his feet's edges too: CLIMB_NEAR; further, the limbs on the holds only)
    // at a car's door: his hand on its handle (sim/occupants.js doorHand, FEAT-260)
    // a belayer's hands on the rope (sim/climbGym.js belayHands, FEAT-306)
    if (!f.rideIK && e.belayHands && !e.onRock) f.rideIK = belayIK(e, (f.belayIKPose ??= { hands: { L: new THREE.Vector3(), R: new THREE.Vector3() }, w: { hands: 1, feet: 0, seat: 0 }, reach: false }));
    if (!f.rideIK && e.carIK) {
      const P = carEntryIK(e, f.carIKPose);
      if (P) f.rideIK = f.carIKPose = P;
    }
    if (!f.rideIK && e.doorHand) {
      const P = doorIK(e, f.doorIKPose);
      if (P) f.rideIK = f.doorIKPose = P;
    }
    if (f.setIKPose) f.setIKPose(e.onRock?.pose ? climbIK(e.onRock.pose, !lod.cam || Math.hypot(e.p[0] - lod.cam[0], e.p[1] - lod.cam[1], e.p[2] - lod.cam[2]) < CLIMB_NEAR) : f.rideIK ?? null);
    // his face (operator/faceAnim.js): what he is going through, a line of his said, whom he looks at
    // (his eyes to e.lookAt, or to you while he speaks to you); nothing of it away from the camera
    // (hidden behind the world, render/culling.js: his face is not seen and casts nothing of its own: left as it was)
    const hid = !!f.lodPerson?.userData.occluded;
    if (e.dead) f.setFaceState('dead');
    else if (f.faceLevel > 0 && !hid) f.setFaceState(faceStateOf(e, world.time ?? time));
    // (its life besides the pose, PLAN3 ET: tears, red eyes, the flush, a blind eye, freckles, bruises, fear's goosebumps;
    // on the full sculpt only: the ladder's close and near rungs)
    if (f.detail && f.setLife && !hid) f.setLife(lifeOf(e, world.time ?? time));
    // (a line of his in his voice: its pace and loudness, audio/voice.js)
    if (e.speech) e.speech !== f.face.spoken ? f.say(e.speech, null, voiceOf(e)) : f.say(e.speech);
    // (talking at table or at the bar with no line of his own: his lips go on a murmur)
    else if (f.faceLevel === 2 && !f.face.speaking && !e.dead && /^talk/.test(f.shown ?? '')) f.say(MURMUR[(k + Math.floor(time / 3)) % MURMUR.length]);
    // (FEAT-468, WP-PEOPLEREAL: a time-based emotion's sound (the sneeze's, faceLife.json once.sound: its own, audio/voice.js)
    // heard in a scene too, in his voice, as loud as his distance lets a voice be (speechVolumeAt; played as the groups' cues
    // are, audio/radio.js playVocal: not placed); his face plays it only near the camera, so only a near man's is heard)
    const cue = f.face?.takeCue?.();
    if (cue?.vocal && !hid && !e.dead) {
      const V = voiceOf(e), d = lod.cam ? Math.hypot(e.p[0] - lod.cam[0], e.p[1] - lod.cam[1], e.p[2] - lod.cam[2]) : 0;
      if (V) playVocal(cue.vocal, { ...V, loud: (V.loud ?? 1) * speechVolumeAt(d) }, null);
    }
    // (FEAT-355: from the rung the head turns at, neckTurn.json look.level: the near rung's head and neck too, bones only; the eyes close up)
    if (f.faceLevel >= NECK_TURN.look.level && (f.faceLevel < 2 || f.face.eyes) && !e.dead && !hid) {
      // (what he attends to, PLAN3 ET: his target, the one he talks to, where he saw you, a noise; else you while he speaks)
      const at = attendOf(e, lod.cam, f.face.speaking);
      f.setLookAt(at ? this.scene.localToWorld((f.lookV ??= new THREE.Vector3()).set(at[0], at[1], at[2])) : null);
    } else if (f.lookTarget) f.setLookAt(null);
    if (lodBefore(f, e, k)) {
      f.update(f.lodDt);
      f.lodDt = 0;
      this.mixerUpdates = (this.mixerUpdates ?? 0) + 1;
    }
    // (a lead or reins in his hands: his posed hands for the line to hang from, at the close rung; WP-TACKREINS)
    if (e.tackHold != null || e.handPose) publishHands(f, e, { rung: f.lodRung ?? 0, now: world.time ?? 0, space: this.scene });
    // (FEAT-316: a Rig bench clip he plays on a placed object: his clip at its time, the object in his hands, render/benchPlayDraw.js)
    if (e.benchPlay) (this.benchDraw ??= benchPlayDraw(this.scene)).figure(f, e);
    // dead: the ragdoll takes the bones over from the animation (operator/ragdoll.js)
    // (and thrown from a car, alive: limp while he flies and tumbles, sim/occupants.js; a climber
    // come off the rock, limp as he falls and lies where he landed, ai/climbAI.js m.limp)
    if (e.body?.bones) {
      // a body the sim throws as a ragdoll of its own (sim/bodyRagdoll.js: out through a windscreen):
      // every part where the sim has it (blended in from his seat's pose over its first moment)
      f.ragdoll?.dispose();
      f.ragdoll = null;
      // (its own mark: f.bodyOf is his designed body's, set to this one above already, which left bodyT
      // undefined and the blend NaN: a flung man near the camera drawn nowhere)
      f.bodyT = f.ragBodyOf === e.body ? (f.bodyT ?? 0) + dt : 0;
      f.ragBodyOf = e.body;
      applyBones(f, simBones(e.body.bones), Math.min(1, f.bodyT / 0.1));
    } else if (RAGDOLLS.on && (e.dead || e.ejected || e.limp) && !e.held && !e.rope && e.heliCrew == null && this.ragWorld) {
      // (by the LOD, FEAT-203: far off his arms and legs one capsule each, human.rig.json ragdoll lod 'far')
      f.ragdoll ??= new FigureRagdoll(f, this.ragWorld, { velocity: e.knock?.v ?? e.limp?.v ?? null, lod: lod.cam && Math.hypot(e.p[0] - lod.cam[0], e.p[1] - lod.cam[1], e.p[2] - lod.cam[2]) > RAGDOLLS_FROM_FILES.farLod ? 'far' : 'near' });
      f.ragdoll.apply(dt);
      // a body the sim throws (out through a windscreen, a hip throw: ai/thrown.js) is where the sim
      // has it: the ragdoll gives the limbs, not the place (on the drawn world's voxels, held by the
      // car or the wall it hit, it lay on the bonnet while he flew on and landed metres away)
      const c = e.thrown?.c;
      if (c && f.bones?.hips) {
        const hb = f.bones.hips;
        _hipsTo.set(c[0], c[1], c[2]);
        hb.parent.worldToLocal(_hipsTo);
        hb.position.copy(_hipsTo);
        hb.updateMatrixWorld(true);
      }
    } else if (f.ragdoll) {
      f.ragdoll.dispose();
      f.ragdoll = null;
    }
    lodAfter(f);
    if (e.state === 'lure' && !e.dead && this.flames) {
      const p = new THREE.Vector3();
      f.bones.handL.getWorldPosition(p);
      this.flames.spawn(p.x, p.y + 0.15, p.z, 0, 0.8, 0, 0.25, 0.12, 0, 0.8);
    }
    // (his clothes burning region by region: render/bodyHarmFx.js; this for one alight without that state)
    if (e.onFire > 0 && !e.burn?.lit && this.flames)
      for (let k2 = 0; k2 < 4; k2++) this.flames.spawn(e.p[0] + (Math.random() - 0.5) * 0.5, e.p[1] + Math.random() * 1.7, e.p[2] + (Math.random() - 0.5) * 0.5, 0, 1, 0, 0.3, 0.25, 0, 0.8);
  }

  update(world, time) {
    let list = world?.enemies ?? [];
    if (world && this.useOperator(world)) return this.updateOperators(world, time);
    if (this.opLoading) {
      // (the figures on their way: a city's people, and anyone who is no soldier (a voyage's seamen, the
      // intro's passengers in their coats), stand in as the far crowd does meanwhile, not as the old
      // soldier with his helmet and pack; only soldiers keep that)
      const civ = world?.city ? list : list.filter((e) => e.civilian || e.body === 'bare');
      this.standIns(civ, time);
      if (civ.length) list = civ.length === list.length ? [] : list.filter((e) => !civ.includes(e));
    }
    while (this.figures.length < list.length) this.figures.push(this.figure());
    this.figures.forEach((f, k) => {
      const e = list[k];
      f.g.visible = !!e;
      if (!e) return;
      this.setMood(f, e, world.time ?? time);
      while (f.stains < (e.stains?.length ?? 0)) this.stain(f, e.stains[f.stains++].zone);
      f.flash.visible = (e.flashUntil ?? -1) > (world.time ?? 0);
      f.g.position.set(e.p[0], e.p[1], e.p[2]);
      f.g.rotation.set(0, e.yaw ?? 0, 0);
      tiltAboard(f.g, e);
      // seized by the dragon: held crosswise in its jaws, limbs flailing; gone once swallowed
      if (e.devoured) {
        f.g.visible = false;
        return;
      }
      if (e.held) {
        f.g.rotation.set(-(e.heldPitch ?? 0), (e.heldYaw ?? 0) + Math.PI / 2, Math.PI / 2, 'YXZ');
        f.g.position.set(e.p[0], e.p[1], e.p[2]).add(new THREE.Vector3(0, -0.95, 0).applyEuler(f.g.rotation));
        const fl = e.dead ? 0 : Math.sin(time * 9 + k); // (struggling; limp once dead)
        f.legL.upper.rotation.set(0.6 * fl, 0, 0.2);
        f.legR.upper.rotation.set(-0.6 * fl, 0, -0.2);
        f.armL.upper.rotation.set(-1.8 + 0.7 * fl, 0, 0.5);
        f.armR.upper.rotation.set(-1.6 - 0.7 * fl, 0, -0.5);
        return;
      }
      f.hips.position.set(0, f.hips.position.y, 0);
      f.hips.rotation.set(0, 0, 0);
      // a body the sim throws as a ragdoll (sim/bodyRagdoll.js), or flung as a point body (turned by its tilt: sim/flung.js): each part where it is
      const B = e.body?.bones ?? pointBones(e);
      if (B) {
        posePlain(f, B);
        return;
      }
      if (e.dead) {
        f.g.rotation.set(-Math.PI / 2, e.yaw ?? 0, 0, 'YXZ');
        f.g.position.y = e.p[1] + 0.16;
        f.legL.upper.rotation.set(0.1, 0, 0.1);
        f.legR.upper.rotation.set(0.1, 0, -0.15);
        f.armL.upper.rotation.set(-0.3, 0, 0.6);
        f.armR.upper.rotation.set(-0.2, 0, -0.5);
        return;
      }
      // at rest on a seat or in bed (until the sculpted figures are loaded these stand in for them):
      // sitting, the hips on the seat, the thighs forward, the shins down, the rifle across his lap;
      // lying on his back along the bed, his hips at his root
      // in a car's seat, or getting into it: down into the seat by k, his back against the seat back
      // (the hips on the cushion, the thighs forward, the shins down to the pedals, his hands to the
      // wheel or his lap, turned with the car)
      // astride a motorcycle or a bicycle (tilted with it: tiltAboard above): the hips on the saddle,
      // the knees bent forward either side of it, the feet back down to the pegs or pedals, the hands to the bars
      // astride a saddle (FEAT-321): the hips on it, the legs apart down either side of the horse to its stirrups
      const ms = mountStandIn(e);
      if (ms) {
        const out = 0.22 + Math.atan2(ms.splay, CROWD_FIG.hip); // (his legs about as long as the far figure's)
        for (const [leg, s] of [[f.legL, 1], [f.legR, -1]]) {
          leg.upper.rotation.set(-ms.thigh, 0, -out * s);
          leg.lower.rotation.set(CROWD_ASTRIDE.knee * ms.thigh * 0.5, 0, 0);
          leg.foot.rotation.set(0, 0, 0);
        }
        f.hips.position.y = ms.hipY;
        f.torch.visible = false;
        return;
      }
      const bk = bikeStandIn(e);
      if (bk) {
        for (const [leg, s] of [[f.legL, 1], [f.legR, -1]]) {
          leg.upper.rotation.set(-bk.thigh, 0, -0.22 * s); // (its legL on its -x: out is -z)
          leg.lower.rotation.set(CROWD_ASTRIDE.knee * bk.thigh, 0, 0);
          leg.foot.rotation.set(0, 0, 0);
        }
        f.hips.position.y = bk.hipY;
        f.torso.rotation.set(0.3, 0, 0);
        f.head.rotation.set(-0.25, 0, 0);
        for (const [arm, s] of [[f.armL, 1], [f.armR, -1]]) {
          arm.upper.rotation.set(-1.15, 0, -0.1 * s);
          arm.lower.rotation.set(-0.3, 0, 0);
        }
        f.rifle.rotation.set(1.3, -0.2, 0.2);
        f.rifle.position.set(0.05, 0.24, 0.2);
        f.torch.visible = false;
        return;
      }
      const car = carRest(e);
      if (car) {
        const { k, lean } = car;
        for (const [leg, s] of [[f.legL, 1], [f.legR, -1]]) {
          leg.upper.rotation.set((-Math.PI / 2 + lean * 0.5) * k, 0, 0.06 * s * k);
          leg.lower.rotation.set((Math.PI / 2 - 0.2) * k, 0, 0);
          leg.foot.rotation.set(0, 0, 0);
        }
        f.hips.position.y = 0.93 + (SIT_HIPS - 0.93) * k;
        f.torso.rotation.set(-lean, 0, 0);
        f.head.rotation.set(lean * 0.8, 0, 0);
        const drive = e.inCar?.seats?.find((s) => s.who === e)?.drive;
        for (const [arm, s] of [[f.armL, 1], [f.armR, -1]]) {
          arm.upper.rotation.set((drive ? -1.1 : -0.55) * k + -0.35 * (1 - k), 0, 0.15 * s);
          arm.lower.rotation.set((drive ? -0.5 : -0.8) * k + -1.1 * (1 - k), 0, 0);
        }
        f.rifle.rotation.set(1.3, -0.2, 0.2);
        f.rifle.position.set(0.05, 0.24, 0.2);
        f.torch.visible = false;
        if (e.inCar) carTurn(f.g, e);
        return;
      }
      const rest = restPose(e, world.time ?? time);
      if (rest) {
        for (const [leg, s] of [[f.legL, 1], [f.legR, -1]]) {
          leg.upper.rotation.set(rest === 'sit' ? -Math.PI / 2 : 0, 0, rest === 'sit' ? 0.06 * s : 0.04 * s);
          leg.lower.rotation.set(rest === 'sit' ? Math.PI / 2 : 0.05, 0, 0);
          leg.foot.rotation.set(0, 0, 0);
        }
        f.hips.position.y = rest === 'sit' ? SIT_HIPS : 0.93;
        f.torso.rotation.set(rest === 'sit' ? 0.05 : 0, 0, 0);
        f.rifle.rotation.set(1.3, -0.2, 0.2);
        f.rifle.position.set(0.05, 0.24, 0.2);
        f.armR.upper.rotation.set(rest === 'sit' ? -0.55 : 0.05, 0, -0.15);
        f.armR.lower.rotation.set(rest === 'sit' ? -0.8 : -0.1, 0, 0);
        f.armL.upper.rotation.set(rest === 'sit' ? -0.55 : 0.05, 0, 0.15);
        f.armL.lower.rotation.set(rest === 'sit' ? -0.8 : -0.1, 0, 0);
        f.head.rotation.set(0.05, 0, 0);
        f.torch.visible = false;
        if (rest === 'lie') {
          const yw = e.yaw ?? 0;
          f.g.rotation.set(-Math.PI / 2, yw, 0, 'YXZ');
          f.g.position.set(e.p[0] + Math.sin(yw) * 0.93, e.p[1] + 0.1, e.p[2] + Math.cos(yw) * 0.93);
        }
        return;
      }
      const run = e.state === 'flee' || e.state === 'retreat' || (e.state === 'investigate' && e.urgent);
      const ph = e.walkPhase ?? 0;
      const amp = e.moving ? (run ? 0.75 : 0.45) : 0;
      // legs: swing at the hip, the knee bends as the foot comes through, the foot stays level
      const W = e.wounds ?? {};
      for (const [leg, o, hurt] of [[f.legL, 0, W.legL], [f.legR, Math.PI, W.legR]]) {
        const sw = Math.sin(ph + o);
        const hip = -sw * amp * (hurt ? 0.35 : 1); // a wounded leg is dragged
        if (e.crawling) {
          leg.upper.rotation.set(-0.2, 0, 0);
          leg.lower.rotation.set(0.3 + Math.max(0, sw) * 0.6, 0, 0);
          leg.foot.rotation.set(0, 0, 0);
          continue;
        }
        const knee = Math.max(0, Math.cos(ph + o)) * amp * 1.4 + (e.moving ? 0.08 : 0.03);
        leg.upper.rotation.set(hip, 0, 0);
        leg.lower.rotation.set(knee, 0, 0);
        leg.foot.rotation.set(-(hip + knee) * 0.6, 0, 0);
      }
      f.hips.position.y = 0.93 - (e.moving ? Math.abs(Math.sin(ph)) * 0.025 + (run ? 0.03 : 0) : 0);
      f.torso.rotation.set(run ? 0.2 : 0.03, Math.sin(ph) * amp * 0.12, 0);
      // arms to the rifle: low ready walking, raised to the shoulder when looking
      const look = e.state === 'investigate' || e.aiming;
      const lure = e.state === 'lure';
      if (e.crawling) {
        // both legs hit: dragging themselves along the floor
        f.g.rotation.set(-1.35, e.yaw ?? 0, 0, 'YXZ');
        f.g.position.y = e.p[1] + 0.22;
      }
      f.rifle.rotation.set(look ? -0.02 : 0.5, look ? 0 : -0.3, look ? 0 : 0.15);
      f.rifle.position.set(0.05, look ? 0.33 : 0.24, look ? 0.24 : 0.2);
      f.armR.upper.rotation.set(look ? -0.9 : -0.35, 0, -0.18);
      f.armR.lower.rotation.set(look ? -1.0 : -1.25, 0, 0);
      if (lure) {
        f.armL.upper.rotation.set(-2.2, 0, 0.2);
        f.armL.lower.rotation.set(-0.3, 0, 0);
      } else {
        f.armL.upper.rotation.set(look ? -1.25 : -0.7, 0, 0.42);
        f.armL.lower.rotation.set(look ? -0.75 : -1.1, 0, 0);
      }
      // an arm that is hit hangs; the rifle points at the floor
      for (const [arm, hurt] of [[f.armL, W.armL], [f.armR, W.armR]]) {
        if (!hurt) continue;
        arm.upper.rotation.set(0.05, 0, arm === f.armL ? 0.12 : -0.12);
        arm.lower.rotation.set(-0.15, 0, 0);
      }
      if (e.canFire === false) f.rifle.rotation.set(1.25, -0.2, 0.2);
      f.head.rotation.set(look ? 0.05 : 0.08, look ? Math.sin(time * 1.3 + k) * 0.5 : 0, 0);
      f.torch.visible = lure;
      if (lure && this.flames) {
        const p = new THREE.Vector3();
        f.torch.getWorldPosition(p);
        this.flames.spawn(p.x, p.y + 0.15, p.z, 0, 0.8, 0, 0.25, 0.12, 0, 0.8);
      }
      if (e.onFire > 0 && !e.burn?.lit && this.flames)
        for (let k2 = 0; k2 < 4; k2++) this.flames.spawn(e.p[0] + (Math.random() - 0.5) * 0.5, e.p[1] + Math.random() * 1.7, e.p[2] + (Math.random() - 0.5) * 0.5, 0, 1, 0, 0.3, 0.25, 0, 0.8);
    });
  }
}

/** Within this of the camera (m) a climber's hands are turned to their grips and his feet to their edges (ai/climbTech.js); beyond it, only put on the holds. */
export const CLIMB_NEAR = 16;
/**
 * A climber's pose (ai/climbAI.js m.onRock.pose, world points) as the figure's IK pose: his whole
 * body on the line of his torso about his hips (operator/rig.js applyIKPose), his pelvis turned,
 * and the knees and elbows pointed away from the rock: out to the side and off the face, a drop
 * knee in and down, a hooking leg's knee up, a backstep's knee in; a flagging leg's knee by its
 * flag (out: to its side; rear: behind the other leg; inside: in front of it); the elbows out and
 * down, a gaston's up and out, an undercling's down. Near (CLIMB_NEAR) each hand turned to its grip
 * (palm and fingers: `handDir`) and each foot to how it stands (toe and sole: `footDir`).
 */
export function climbIK(P, near = true) {
  const v = (p) => (p ? new THREE.Vector3(p[0], p[1], p[2]) : null);
  const out = v(P.out) ?? new THREE.Vector3(-Math.sin(P.yaw), 0, -Math.cos(P.yaw));
  const torso = v(P.torso) ?? new THREE.Vector3(0, 1, 0);
  // (his left, across his body: the figure's +x turned by his yaw)
  const left = new THREE.Vector3(Math.cos(P.yaw), 0, -Math.sin(P.yaw));
  const knee = {}, elbow = {};
  for (const [s, k] of [['L', 1], ['R', -1]]) {
    const side = left.clone().multiplyScalar(k);
    const g = P.grip?.[s]?.name;
    elbow[s] = g === 'gaston' ? side.clone().multiplyScalar(1).addScaledVector(out, 0.6).addScaledVector(torso, 0.2)
      : g === 'undercling' ? torso.clone().multiplyScalar(-1).addScaledVector(out, 0.7).addScaledVector(side, 0.3)
      : side.clone().multiplyScalar(0.6).addScaledVector(out, 1).addScaledVector(torso, -0.4);
    const t = P.tech?.[s];
    knee[s] =
      t === 'flagRear' ? side.clone().multiplyScalar(-0.4).addScaledVector(out, 1).addScaledVector(torso, -0.25)
      : t === 'flagIn' ? side.clone().multiplyScalar(-0.5).addScaledVector(out, 1.1).addScaledVector(torso, 0.2)
      : t === 'flagOut' || t === 'flag' ? side.clone().multiplyScalar(1).addScaledVector(out, 0.5)
      : P.foot?.[s]?.edge === 'outside' && t !== 'drop' ? side.clone().multiplyScalar(-0.15).addScaledVector(out, 1).addScaledVector(torso, -0.45)
      : t === 'drop' ? torso.clone().multiplyScalar(-1).addScaledVector(side, -0.45).addScaledVector(out, 0.45)
      : t === 'heel' || t === 'toeHook' ? side.clone().multiplyScalar(0.35).addScaledVector(torso, 0.4).addScaledVector(out, 1)
      // (topping out, ai/climbAI.js topOutStep: the knee up forward over the top, then standing on it)
      : t === 'mantle' ? out.clone().multiplyScalar(-1).addScaledVector(torso, 0.3).addScaledVector(side, 0.15)
      : side.clone().multiplyScalar(0.9).addScaledVector(out, 0.6).addScaledVector(torso, 0.1);
  }
  const handDir = {}, footDir = {};
  if (near)
    for (const s of ['L', 'R']) {
      const G = P.grip?.[s], Fo = P.foot?.[s];
      if (G && P.hands[s]) handDir[s] = { palm: v(G.palm), fingers: v(G.fingers) };
      if (Fo && P.feet[s]) footDir[s] = { toe: v(Fo.toe), sole: v(Fo.sole) };
    }
  // (limits: each limb bent about its own hinge, the joints within the human range: operator/jointLimits.js, FEAT-267)
  return { hips: v(P.hips), torso, twist: P.twist ?? 0, hands: { L: v(P.hands.L), R: v(P.hands.R) }, feet: { L: v(P.feet.L), R: v(P.feet.R) }, knee, elbow, handDir, footDir, limits: true, wall: P.wall ? { p: v(P.wall), n: out.clone().normalize() } : null };
}
