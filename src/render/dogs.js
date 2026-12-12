import * as THREE from 'three';
import { mat } from './materials.js';
import { BREEDS } from '../models/dog.js';
import { mergeCreature } from './animals.js';
import { GROOM_VERT_DECL, GROOM_FRAG_DECL, groomVertex, GROOM_PROJECT, groomStrandPoint, GROOM_DISCARD, GROOM_COLOUR, GROOM_LIGHT, groomUniforms, updateCreatureFur, applyCreatureGroom } from './furGroom.js';
import { BREEDS as DOG_BREEDS } from '../models/dog.js';
import { bonesOf, clipFor, sampleClip, applyPose } from '../rig/beastClips.js';
import { patchShader } from './shaderPatch.js';
import { setFurMood } from './furGroom.js';
import { LIVE } from './quality.js';
import { cullStatic } from './culling.js';

/**
 * Working dogs drawn (PLAN3 U; sim/dogs.js w.dogs): a body of parts (the chest, the loins, the
 * rump, the neck, the head with its muzzle, jaw, ears and eyes, the tail in three pieces, four legs
 * of two pieces and a paw), each covered in fur: shells (the part drawn again a few millimetres
 * further out each time, eight times, instanced), strands where a noise is over a threshold that
 * rises with the shell, so they thin to their tips; the coat's pattern by the breed (a shepherd's
 * black saddle on tan, its paler belly, its dark mask).
 *
 * Its gaits by its speed (sim/dogs.js gaitOf): a walk (lateral sequence: left hind, left fore,
 * right hind, right fore), a trot (diagonal pairs), a gallop (rotary: the hinds, then the fores;
 * the spine flexing and the body pitching); and its acts: sit, lie, sniff (nose to the ground),
 * bark (the jaw snapping, the head jerking), bite and hold (head low, jaw clamped, pulling), pant;
 * a wolf's howl (sitting, the muzzle to the sky), asleep (curled, the head down, the eyes shut).
 *
 * Its mood (sim/animalLife.js d.mood; PLAN3 FE), close up by the tier (render/quality.js
 * TIER_SECTIONS.animalLife): the ears turned to a sound and pricked, laid back flat in fear or
 * anger, drooping at rest, twitching now and then; the tail wagging (joy), tucked (fear), held high
 * (alert, angry), low; the head turned to the sound; the hackles up along the neck and the back
 * (render/furGroom.js setFurMood); the lips back off the teeth; the eyes wide, narrow or shut.
 */
const SHELLS = 8;

function furMaterial(coat, furLen, part, merged = false) {
  // merged (render/animals.js mergeCreature): one material for all of a dog's fur, each part's
  // fur length and part by vertex (aFurA: x the length, y the part)
  const U = {
    uFur: { value: furLen },
    uBack: { value: new THREE.Color(...coat.back) },
    uBody: { value: new THREE.Color(...coat.body) },
    uBelly: { value: new THREE.Color(...coat.belly) },
    uMask: { value: new THREE.Color(...coat.mask) },
    uPart: { value: part }, // 0 trunk, 1 leg, 2 head, 3 tail, 4 muzzle
    // (merged: its groom by vertex, sim/groom.js; the weather, the wind, the highlight: render/furGroom.js)
    ...(merged ? groomUniforms(coat.back) : {}),
  };
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 });
  m.userData.fur = { furLen, part, s: 1, density: 220, axis: 0, off: 0 };
  m.userData.mergedMaterial = () => furMaterial(coat, 0, 0, true);
  if (merged) m.userData.furU = U;
  patchShader(m, 'dogs:39', (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aShell;\nvarying float vShell;\nvarying vec3 vFP;\nvarying vec3 vFN;' + (merged ? '\nattribute vec4 aFurA;\nvarying float vPart;\n' + GROOM_VERT_DECL : '\nuniform float uFur;'))
      .replace('#include <begin_vertex>', `#include <begin_vertex>
${merged ? 'float uFur = aFurA.x;\nvPart = aFurA.y;' : ''}
vShell = aShell;
vFP = position;
vFN = normal;
// (the shells out along the normal, drooping a little with gravity towards their tips)
${merged ? groomVertex(0.35) : 'transformed += normal * aShell * uFur;\ntransformed.y -= aShell * aShell * uFur * 0.35;'}`)
      .replace('#include <project_vertex>', merged ? GROOM_PROJECT + '\n#include <project_vertex>' : '#include <project_vertex>');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform vec3 uBack, uBody, uBelly, uMask;
${merged ? 'varying float vPart;' : 'uniform float uPart;'}
varying float vShell;
varying vec3 vFP;
varying vec3 vFN;
${merged ? GROOM_FRAG_DECL : ''}
float fh(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  ${merged ? 'float uPart = floor(vPart + 0.5);' : ''}
  // the strands: a cell of the surface a strand; past the first shell, only where it is long enough
  ${merged ? groomStrandPoint('220.0') : 'vec3 gP = vFP;'}
  vec3 q = floor(gP * 220.0);
  float len = fh(q);
  if (vShell > 0.01 && len < vShell * 0.92 + 0.06) discard;
  ${merged ? GROOM_DISCARD : ''}
  vec3 N = normalize(vFN);
  vec3 c = uBody;
  if (uPart < 0.5) c = mix(mix(uBelly, uBody, smoothstep(-0.7, -0.2, N.y)), uBack, smoothstep(0.25, 0.6, N.y));
  else if (uPart < 1.5) c = mix(uBody, uBelly, 0.3);
  else if (uPart < 2.5) c = mix(uBody, uBack, smoothstep(0.2, 0.7, N.y) * 0.8);
  else if (uPart < 3.5) c = mix(uBack, uBody, 0.35);
  else c = uMask;
  // (each strand its own shade; darker at the root: in the shade of the others)
  c *= (0.82 + 0.3 * fh(q + 3.7)) * (0.55 + 0.45 * vShell + 0.1);
  ${merged ? GROOM_COLOUR : ''}
  diffuseColor.rgb = c;
}${merged ? GROOM_LIGHT.colour : ''}`)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + (merged ? GROOM_LIGHT.light : ''));
  });
  m.customProgramCacheKey = () => (merged ? 'dog-fur-merged-v2' : 'dog-fur-v1');
  return m;
}

/** A part drawn furred: its skin and its shells (one instanced draw). */
function furred(geo, mat) {
  const g = geo.clone();
  g.setAttribute('aShell', new THREE.InstancedBufferAttribute(Float32Array.from({ length: SHELLS }, (_, k) => k / (SHELLS - 1)), 1));
  const m = new THREE.InstancedMesh(g, mat, SHELLS);
  const I = new THREE.Matrix4();
  for (let k = 0; k < SHELLS; k++) m.setMatrixAt(k, I);
  m.castShadow = true;
  m.receiveShadow = true;
  cullStatic(m, 1.7 * (mat.userData.fur?.furLen ?? 0.1) + 0.01); // (the shells stand off the part by the hair's length)
  return m;
}

/** A dog's figure: its parts in a hierarchy, the pivots the gaits turn. */
export function buildDog(breed = 'shepherd', size = 1) {
  const B = BREEDS[breed] ?? BREEDS.shepherd;
  const s = (B.withers / 0.62) * size;
  const fur = B.fur;
  const M = { trunk: furMaterial(B.coat, fur, 0), leg: furMaterial(B.coat, fur * 0.5, 1), head: furMaterial(B.coat, fur * 0.6, 2), tail: furMaterial(B.coat, fur * (B.tail === 'bushy' ? 1.6 : B.tail === 'curled' ? 1.3 : 0.6), 3), muzzle: furMaterial(B.coat, fur * 0.25, 4) };
  const dark = new THREE.MeshStandardMaterial({ color: 0x0a0807, roughness: 0.35 });
  const pink = new THREE.MeshStandardMaterial({ color: 0xc2585f, roughness: 0.5 });
  const root = new THREE.Group();
  const body = new THREE.Group(); // (pitches and bobs with the gait)
  root.add(body);
  body.position.y = 0.5 * s;
  const ell = (rx, ry, rz) => new THREE.SphereGeometry(1, 18, 12).scale(rx, ry, rz);
  const chest = furred(ell(0.15 * s, 0.17 * s, 0.22 * s), M.trunk);
  chest.position.set(0, 0.02 * s, 0.2 * s);
  const rump = furred(ell(0.13 * s, 0.14 * s, 0.2 * s), M.trunk);
  rump.position.set(0, 0.03 * s, -0.24 * s);
  const loin = furred(ell(0.12 * s, 0.12 * s, 0.26 * s), M.trunk);
  loin.position.set(0, 0.04 * s, -0.02 * s);
  body.add(chest, rump, loin);
  // the neck and the head
  const neck = new THREE.Group();
  neck.position.set(0, 0.1 * s, 0.36 * s);
  neck.rotation.x = -0.75;
  body.add(neck);
  const neckM = furred(ell(0.08 * s, 0.08 * s, 0.16 * s), M.trunk);
  neckM.position.z = 0.1 * s;
  neck.add(neckM);
  const head = new THREE.Group();
  head.position.z = 0.22 * s;
  neck.add(head);
  const skull = furred(ell(0.085 * s, 0.08 * s, 0.1 * s), M.head);
  skull.rotation.x = 0.75;
  head.add(skull);
  const snout = new THREE.Group();
  snout.rotation.x = 0.75;
  head.add(snout);
  const muzzle = furred(new THREE.CylinderGeometry(0.032 * s, 0.05 * s, 0.15 * s, 12).rotateX(Math.PI / 2), M.muzzle);
  muzzle.position.set(0, -0.015 * s, 0.13 * s);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.022 * s, 10, 8), dark);
  nose.position.set(0, -0.005 * s, 0.205 * s);
  const jaw = new THREE.Group(); // (opens: bark, pant, bite)
  jaw.position.set(0, -0.045 * s, 0.07 * s);
  const jawM = furred(new THREE.CylinderGeometry(0.022 * s, 0.035 * s, 0.13 * s, 10).rotateX(Math.PI / 2), M.muzzle);
  jawM.position.z = 0.065 * s;
  const tongue = new THREE.Mesh(new THREE.BoxGeometry(0.035 * s, 0.008 * s, 0.11 * s), pink);
  tongue.position.set(0, 0.012 * s, 0.08 * s);
  jaw.add(jawM, tongue);
  const ears = [], eyes = [];
  for (const x of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.012 * s, 8, 6), dark);
    eye.position.set(x * 0.045 * s, 0.03 * s, 0.075 * s);
    snout.add(eye);
    eyes.push(eye);
    // (each ear pivots at its base: turned, pricked, laid back by the mood; a pricked one a flattened cone, its opening forward)
    const drop = B.ears === 'drop';
    const ear = furred(drop ? ell(0.012 * s, 0.07 * s, 0.045 * s).translate(0, -0.05 * s, 0) : new THREE.ConeGeometry(0.045 * s, 0.11 * s, 8).scale(1, 1, 0.55).translate(0, 0.055 * s, 0), M.head);
    ear.position.set(x * 0.05 * s, drop ? 0.05 * s : 0.035 * s, -0.02 * s);
    ear.rotation.z = -x * 0.25;
    snout.add(ear);
    ears.push({ m: ear, x, drop, rz: -x * 0.25 });
  }
  // the teeth the lips draw back from (a snarl: shown by their scale)
  const teeth = new THREE.Mesh(new THREE.BoxGeometry(0.05 * s, 0.014 * s, 0.05 * s), mat('bone', { color: 0xe8e0cc, rough: 0.4, vary: 0 }));
  teeth.position.set(0, -0.045 * s, 0.15 * s);
  snout.add(teeth);
  snout.add(muzzle, nose, jaw);
  // the tail: three pieces from the croup
  const tail = [];
  let par = body;
  let at = new THREE.Vector3(0, 0.08 * s, -0.42 * s);
  for (let k = 0; k < 3; k++) {
    const seg = new THREE.Group();
    seg.position.copy(at);
    seg.rotation.x = k === 0 ? (B.tail === 'curled' ? -1.9 : 0.9) : B.tail === 'curled' ? -0.6 : 0.25;
    par.add(seg);
    const L = 0.12 * s;
    const m = furred(new THREE.CylinderGeometry(0.02 * s * (1 - k * 0.25), 0.03 * s * (1 - k * 0.25), L, 8).translate(0, -L / 2, 0), M.tail);
    seg.add(m);
    tail.push(seg);
    par = seg;
    at = new THREE.Vector3(0, -L, 0);
  }
  // the legs: shoulder / hip, elbow / stifle, paw
  const legs = {};
  for (const [id, x, z, front] of [['LF', 0.09, 0.27, true], ['RF', -0.09, 0.27, true], ['LH', 0.085, -0.3, false], ['RH', -0.085, -0.3, false]]) {
    const top = new THREE.Group();
    top.position.set(x * s, -0.02 * s, z * s);
    body.add(top);
    const L1 = (front ? 0.24 : 0.23) * s, L2 = (front ? 0.26 : 0.27) * s;
    const up = furred(new THREE.CylinderGeometry(0.04 * s, (front ? 0.055 : 0.07) * s, L1, 10).translate(0, -L1 / 2, 0), M.leg);
    top.add(up);
    const low = new THREE.Group();
    low.position.y = -L1;
    top.add(low);
    const lo = furred(new THREE.CylinderGeometry(0.022 * s, 0.035 * s, L2, 8).translate(0, -L2 / 2, 0), M.leg);
    low.add(lo);
    const paw = furred(ell(0.035 * s, 0.022 * s, 0.05 * s).translate(0, 0, 0.015 * s), M.leg);
    paw.position.y = -L2;
    low.add(paw);
    legs[id] = { top, low, front, L1, L2 };
  }
  const F = { root, body, neck, head, snout, jaw, tongue, tail, legs, ears, eyes, teeth, s, phase: 0, mats: Object.values(M), curled: B.tail === 'curled' };
  // (its clips by keys, made in the Rig: rig/beastClips.js; kept under its breed, its rest held)
  F.clipKey = 'dog:' + (BREEDS[breed] ? breed : 'shepherd');
  bonesOf(F);
  return F;
}

const TAU = Math.PI * 2;
// the legs' phase offsets per gait (of the stride: 0..1)
const OFFSETS = {
  walk: { LH: 0, LF: 0.25, RH: 0.5, RF: 0.75 },
  trot: { LF: 0, RH: 0, RF: 0.5, LH: 0.5 },
  gallop: { LH: 0, RH: 0.1, LF: 0.45, RF: 0.55 },
};
const STRIDE = { walk: 0.75, trot: 1.3, gallop: 2.6 };

/** Pose dog figure F for its state (anim, speed) at time t (dt since the last). */
export function poseDog(F, d, t, dt) {
  poseDogBy(F, d, t, dt);
  // (a clip of its own by keys for this act, made in the Rig: in place of the built-in move; rig/beastClips.js)
  const K = F.clipKey && d.anim ? clipFor(F.clipKey, d.anim) : null;
  if (K) applyPose(F, sampleClip(K, t), null);
}
function poseDogBy(F, d, t, dt) {
  const { body, neck, head, jaw, tongue, tail, legs, s } = F;
  const v = d.speed ?? 0;
  const gait = v < 0.15 ? null : v < 2.2 ? 'walk' : v < 5.5 ? 'trot' : 'gallop';
  const anim = d.anim ?? 'stand';
  // (the stride's phase: by the distance covered)
  if (gait) F.phase = (F.phase + (v * dt) / (STRIDE[gait] * s)) % 1;
  // defaults: standing square, head up, tail level, mouth closed
  body.position.y = 0.5 * s;
  body.rotation.set(0, 0, 0);
  neck.rotation.x = -0.75;
  head.rotation.set(0, 0, 0);
  jaw.rotation.x = 0;
  tongue.visible = false;
  for (const L of Object.values(legs)) {
    L.top.rotation.x = 0;
    L.low.rotation.x = 0;
    L.top.position.y = -0.02 * s;
  }
  const wag = Math.sin(t * (anim === 'bark' ? 14 : 9)) * (anim === 'sit' || anim === 'stand' ? 0.35 : 0.15);
  tail[0].rotation.z = wag;
  if (gait) {
    const O = OFFSETS[gait];
    const amp = gait === 'walk' ? 0.38 : gait === 'trot' ? 0.55 : 0.85;
    for (const [id, L] of Object.entries(legs)) {
      const ph = TAU * ((F.phase + O[id]) % 1);
      const sw = Math.sin(ph);
      L.top.rotation.x = amp * sw * (L.front ? 1 : 0.9);
      // (the foot lifted on the way forward: the lower leg folds)
      const lift = Math.max(0, Math.cos(ph));
      L.low.rotation.x = L.front ? -0.9 * lift * amp : 0.9 * lift * amp;
    }
    // the body: bobbing at twice the stride (walk, trot); the gallop pitching and its back flexing
    if (gait === 'gallop') {
      const g = TAU * F.phase;
      body.rotation.x = 0.12 * Math.sin(g);
      body.position.y = 0.5 * s + 0.06 * s * Math.max(0, Math.sin(g + 1));
      neck.rotation.x = -0.45 - 0.15 * Math.sin(g);
      tail[0].rotation.x = 0.4;
    } else body.position.y = 0.5 * s + 0.012 * s * Math.sin(TAU * F.phase * 2);
    if (gait === 'trot' || gait === 'gallop') neck.rotation.x += 0.2; // (head lower, forward)
  }
  switch (anim) {
    case 'sit': {
      body.rotation.x = -0.55;
      body.position.y = 0.36 * s;
      legs.LH.top.rotation.x = legs.RH.top.rotation.x = 1.5;
      legs.LH.low.rotation.x = legs.RH.low.rotation.x = -2.3;
      legs.LF.top.rotation.x = legs.RF.top.rotation.x = 0.5;
      neck.rotation.x = -1.0;
      head.rotation.x = 0.8; // (the head level: the body is pitched up)
      break;
    }
    case 'lie': {
      body.position.y = 0.17 * s;
      for (const L of [legs.LF, legs.RF]) (L.top.rotation.x = 1.4), (L.low.rotation.x = -0.2);
      for (const L of [legs.LH, legs.RH]) (L.top.rotation.x = 1.3), (L.low.rotation.x = -2.4);
      neck.rotation.x = -0.35;
      break;
    }
    case 'sniff': {
      // nose to the ground, swinging a little from side to side
      neck.rotation.x = 0.55;
      head.rotation.x = 0.35;
      neck.rotation.y = 0.18 * Math.sin(t * 3.1);
      jaw.rotation.x = 0.03 * Math.abs(Math.sin(t * 22));
      break;
    }
    case 'bark': {
      const b = Math.max(0, Math.sin(t * 13));
      jaw.rotation.x = 0.6 * b;
      head.rotation.x = -0.12 * b;
      neck.rotation.x = -0.8 - 0.08 * b;
      tongue.visible = b > 0.3;
      break;
    }
    case 'howl': {
      // (a wolf's: sitting, the muzzle to the sky, the jaw a little open, trembling)
      body.rotation.x = -0.55;
      body.position.y = 0.36 * s;
      legs.LH.top.rotation.x = legs.RH.top.rotation.x = 1.5;
      legs.LH.low.rotation.x = legs.RH.low.rotation.x = -2.3;
      legs.LF.top.rotation.x = legs.RF.top.rotation.x = 0.5;
      neck.rotation.x = -1.55;
      head.rotation.x = -0.35;
      jaw.rotation.x = 0.3 + 0.04 * Math.sin(t * 31);
      break;
    }
    case 'bite': {
      // head low and forward, jaw clamped, shaking and pulling back
      neck.rotation.x = -0.1;
      head.rotation.set(0.15, 0.25 * Math.sin(t * 9), 0.1 * Math.sin(t * 9));
      jaw.rotation.x = 0.1;
      body.position.y = 0.44 * s;
      body.rotation.x = -0.08;
      for (const L of [legs.LH, legs.RH]) (L.top.rotation.x = -0.3), (L.low.rotation.x = 0.6);
      break;
    }
    default:
      // standing, waiting: panting when it has been running
      F.heat = Math.max(0, (F.heat ?? 0) + dt * ((v > 4 ? 0.3 : 0) - 0.03));
      if (!gait && F.heat > 0.2) {
        jaw.rotation.x = 0.3 + 0.08 * Math.sin(t * 16);
        tongue.visible = true;
      }
  }
  if (gait && anim !== 'sniff') F.heat = Math.max(0, (F.heat ?? 0) + dt * (v > 4 ? 0.3 : 0));
  if (d.asleep && anim === 'lie') neck.rotation.x = 0.15; // (asleep: the head down on its paws)
}

/**
 * The mood shown (sim/animalLife.js d.mood): L { mood, twitch, hackles, face } what is drawn at its
 * distance by the tier (render/quality.js TIER_SECTIONS.animalLife).
 */
export function poseDogMood(F, d, t, L) {
  const M = d.mood;
  const { ears, tail, neck, jaw, teeth, eyes } = F;
  if (!M || !L.mood) {
    for (const e of ears) e.m.rotation.set(0, 0, e.rz);
    if (teeth) teeth.scale.setScalar(0.001);
    if (F.furUp) (F.furUp = 0), setFurMood(F, 0, 0);
    return;
  }
  // the ears: turned to the sound (the near ear more), pricked; laid back flat; drooping out to the sides; a twitch now and then
  const seed = d.seed ?? (Math.abs(d.p[0] * 0.13) % 1);
  for (const e of ears) {
    const yaw = M.earYaw * (e.x * M.earYaw < 0 ? 1 : 0.6) * (1 - M.flat);
    let z = e.rz - e.x * (0.45 * M.droop + 0.25 * M.flat);
    if (L.twitch) {
      const ph = (t * 0.31 + e.x * 0.17 + seed + 4) % 1;
      if (ph < 0.04) z += e.x * 0.35 * Math.sin((ph / 0.04) * Math.PI);
    }
    if (e.drop) e.m.rotation.set(0.35 * M.prick - 0.6 * M.flat, yaw * 0.4, z);
    else e.m.rotation.set(0.2 * M.prick - 1.15 * M.flat + 0.15 * M.droop, yaw, z);
  }
  // afraid and standing: crouched, the head low (cowering)
  if (M.fear > 0.3 && d.anim === 'stand' && (d.speed ?? 0) < 0.15) {
    F.body.position.y -= 0.12 * F.s * M.fear;
    F.body.rotation.x += 0.1 * M.fear;
    neck.rotation.x += 0.45 * M.fear;
  }
  // the head to the sound, standing or sitting
  if ((d.anim === 'stand' || d.anim === 'sit') && (d.speed ?? 0) < 0.15) neck.rotation.y = 0.55 * M.earYaw * M.alert;
  // the tail: held high, wagging, tucked between the legs, or low
  const strong = Math.max(M.high, M.wag, M.tuck);
  if (strong > 0.05) {
    let x = tail[0].rotation.x;
    if (!F.curled || M.tuck > 0.4) {
      x += (2.0 - x) * M.high;
      x += (1.3 - x) * M.wag;
      x += (-0.4 - x) * M.tuck;
    }
    tail[0].rotation.x = x;
    const f = 2 * Math.PI * (2.8 + 1.2 * M.wag);
    tail[0].rotation.z = M.wag * 0.7 * Math.sin(t * f) + (1 - M.wag) * tail[0].rotation.z * (1 - M.tuck) * (1 - M.high * 0.7);
    for (let k = 1; k < tail.length; k++) {
      tail[k].rotation.z = M.wag * 0.35 * Math.sin(t * f - k * 0.9);
      tail[k].rotation.x += 0.45 * M.tuck;
    }
  } else tail[0].rotation.z *= 0.3 + 0.7 * (1 - M.droop); // (at rest: hardly a sway)
  // the hackles up (render/furGroom.js)
  const up = L.hackles ? M.hackles : 0;
  if (Math.abs(up - (F.furUp ?? 0)) > 0.02) (F.furUp = up), setFurMood(F, up, 0);
  // the face: the lips back off the teeth, the jaw a little open; the eyes wide, narrow, shut
  if (L.face) {
    teeth.scale.setScalar(M.snarl > 0.25 ? 1 : 0.001);
    if (M.snarl > 0.25) jaw.rotation.x = Math.max(jaw.rotation.x, 0.14 * M.snarl);
    for (const e of eyes) e.scale.set(1 + 0.2 * M.fear, 0.12 + 0.88 * M.eyes + 0.2 * M.fear, 1);
  } else {
    teeth.scale.setScalar(0.001);
    for (const e of eyes) e.scale.set(1, d.asleep ? 0.12 : 1, 1);
  }
}

/** A dog's coat from its groom (sim/groom.js: its breed's by default, the brushes' over it): render/furGroom.js. */
export function applyDogGroom(F, d) {
  F.groomed = d.groom ?? null;
  return applyCreatureGroom(F, 'dog', { breed: d.breed, size: d.size }, d.groom ?? null, { BREEDS: DOG_BREEDS });
}

export class DogRenderer {
  constructor(parent) {
    this.parent = parent;
    this.figs = new Map();
  }
  update(world, time, dt, eye = null) {
    const D = world?.dogs ?? [];
    const seen = new Set();
    const T = LIVE.animalLife ?? { mood: 40, twitch: 10, hackles: 20, face: 8 };
    for (const d of D) {
      let F = this.figs.get(d);
      if (!F) {
        F = buildDog(d.breed, d.size);
        mergeCreature(F); // (its parts drawn together: render/animals.js)
        this.parent.add(F.root);
        this.figs.set(d, F);
      }
      seen.add(d);
      F.root.visible = !d.dead || true;
      F.root.position.set(d.p[0], d.p[1], d.p[2]);
      F.root.rotation.set(d.dead ? Math.PI / 2 : 0, d.yaw ?? 0, 0, 'YXZ');
      poseDog(F, d.dead ? { anim: 'lie', speed: 0 } : d, time, dt);
      // its mood, close up by the tier (sim/animalLife.js; render/quality.js TIER_SECTIONS.animalLife)
      const dist = eye ? Math.hypot(eye.x - d.p[0], eye.y - d.p[1], eye.z - d.p[2]) : 0;
      poseDogMood(F, d.dead ? { p: d.p } : d, time, { mood: dist < T.mood, twitch: dist < T.twitch, hackles: dist < T.hackles, face: dist < T.face });
      // (its groom, render/furGroom.js: its coat by the brushes; the wind and its motion through it; the weather, d.wx)
      if (F.groomed !== (d.groom ?? null)) applyDogGroom(F, d);
      updateCreatureFur(F, dt, d.wx);
    }
    for (const [d, F] of this.figs)
      if (!seen.has(d)) {
        this.parent.remove(F.root);
        F.root.traverse((o) => o.geometry?.dispose());
        this.figs.delete(d);
      }
  }
}
