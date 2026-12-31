import * as THREE from 'three';
import { mat } from './materials.js';
import { BREEDS } from '../files/creatures.js';
import { mergeCreature, animalLod } from './animals.js';
import { GROOM_VERT_DECL, GROOM_FRAG_DECL, groomVertex, GROOM_PROJECT, groomStrandPoint, GROOM_DISCARD, GROOM_COLOUR, GROOM_LIGHT, groomUniforms, updateCreatureFur, applyCreatureGroom } from './furGroom.js';
import { BREEDS as DOG_BREEDS } from '../files/creatures.js';
import { bonesOf, clipOf, playClip, footLock } from '../rig/beastClips.js';
import { patchShader } from './shaderPatch.js';
import { setFurMood, groomShellDepth } from './furGroom.js';
import { LIVE } from './quality.js';
import { creatureMotion } from '../people/body/tongueSet.js';
import { cullStatic } from './culling.js';
import { partFigure, partFiguresReady, partFigureSettled, buildParts } from './partFigures.js';
import { tuned } from '../rig/rigTuning.js';
import { CoatCardRung, buildMergedCards, creatureRegions, coatsRead } from './coatCards.js';
import { COAT_RULES } from '../sim/coatCards.js';
import FUR_RULES from '../files/rules/fur.json' with { type: 'json' };
import { groundParted } from '../rig/beastGround.js';
import { groundProbeOf } from '../operator/groundIK.js';
import { BeastLimp } from './beastLimp.js';
import { wearTack, updateTack, dropTack } from './animalTack.js';
import { FUR_CLOSE_GLSL, FUR_CLOSE, FC_U, furCloseGlsl, furCloseMaterial, furKAttribute, shortFaceFur, shellPlaces, closeShellCount, shellsAt, setShellCount } from './furClose.js';
import { FUR_VERT_DECL, FUR_FRAG_DECL, FUR_FRAG_LIGHT, furVertTan, furUniforms } from './furShade.js';
import { noseLeather, noseLeatherLod } from './noseLeather.js';
import { shapeCreatureFace, closeCreatureFace, creatureFaceLod, creatureFaceLight, creatureFaceMood } from './creatureFace.js';
import { layQuadDigits, stepDigits, digitsActive, creatureRung, quadLegs, quadWant, CREATURE_DIGITS } from './creatureDigits.js';

/** A dog's legs' colour (linear rgb) from its breed's coat: its body's, a touch of the belly's, in the body's shade (rules fur.json dogLeg; WP-FUR: not the pale columns of before). The shader's the same. */
const LEG = FUR_RULES.dogLeg;
export const dogLegColour = (coat) => coat.body.map((b, i) => (b + (coat.belly[i] - b) * LEG.pale) * LEG.shade);
/** A part's fur length × the breed's (rules fur.json parts.len; the tail by its carriage). */
export const dogFurParts = (B) => ({ trunk: B.fur * FUR_RULES.parts.len.trunk, leg: B.fur * FUR_RULES.parts.len.leg, head: B.fur * FUR_RULES.parts.len.head, tail: B.fur * (B.tail === 'bushy' ? 1.6 : B.tail === 'curled' ? 1.3 : 0.6), muzzle: B.fur * FUR_RULES.parts.len.muzzle });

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
/** The shells of a dog's fur (the far rungs'; render/furClose.js closeShellCount close up). */
export const DOG_SHELLS = SHELLS;

const ssJ = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mixC = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
/**
 * A dog's fur colour (linear rgb) at a part (0 trunk, 1 leg, 2 head, 3 tail, 4 muzzle) and a normal's y, as its shader has
 * it before each strand's shade (WP-FURCLOSE2: its fringe's fins, render/coatCards.js). U: the material's uniforms.
 */
export function dogFurColour(U, part, ny) {
  const c = (k) => U[k].value.toArray();
  if (part < 0.5) return mixC(mixC(c('uBelly'), c('uBody'), ssJ(-0.7, -0.2, ny)), c('uBack'), ssJ(0.25, 0.6, ny));
  if (part < 1.5) return mixC(c('uBody'), c('uBelly'), LEG.pale).map((x) => x * LEG.shade);
  if (part < 2.5) return mixC(c('uBody'), c('uBack'), ssJ(0.2, 0.7, ny) * 0.8);
  if (part < 3.5) return mixC(c('uBack'), c('uBody'), 0.35);
  return c('uMask');
}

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
    // (parted: the highlight along the strand too, as the merged coat's: furShade.js FUR_FRAG_LIGHT, rules fur.json close.kk)
    ...(merged ? {} : furUniforms(FUR_CLOSE.kk)),
  };
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 });
  // (WP-FURCLOSE2: the close strands' soft edges, alpha to coverage where there are samples: render/furClose.js)
  furCloseMaterial(m);
  m.userData.fur = { furLen, part, s: 1, density: 220, axis: 0, off: 0 };
  m.userData.mergedMaterial = () => furMaterial(coat, 0, 0, true);
  // (its uniforms, read by its WebGPU port too: render/tslFur.js furShellNode, WP-WGPU3A)
  m.userData.furU = U;
  // (its fringe's fins' colour, WP-FURCLOSE2: render/coatCards.js)
  m.userData.finColour = (p, ny) => dogFurColour(U, p, ny);
  // (its shells' shadow as drawn on the tiers that cast the fur's: render/furShadow.js, WP-FUR)
  if (merged) m.userData.furDepth = () => groomShellDepth(U, 0.35, 'dog');
  patchShader(m, 'dogs:39', (sh) => {
    Object.assign(sh.uniforms, U, FC_U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aShell;\nvarying float vShell;\nvarying vec3 vFP;\nvarying vec3 vFN;\nvarying float vFcL;' + (merged ? '\nattribute vec4 aFurA;\nvarying float vPart;\n' + GROOM_VERT_DECL : '\nuniform float uFur;\nattribute float aFurK;\n' + FUR_VERT_DECL))
      .replace('#include <begin_vertex>', `#include <begin_vertex>
${merged ? 'float uFur = aFurA.x;\nvPart = aFurA.y;' : ''}
vShell = aShell;
vFP = position;
vFN = normal;
// (the shells out along the normal, drooping a little with gravity towards their tips)
${merged ? groomVertex(0.35) : 'transformed += normal * aShell * uFur * aFurK;\ntransformed.y -= aShell * aShell * uFur * 0.35 * aFurK;\n' + furVertTan('normal - vec3(0.0, 0.7 * aShell, 0.0)')}
// (WP-FURCLOSE3: the fur's length here, for the close rung's short coat: render/furClose.js)
vFcL = ${merged ? 'gFur' : 'uFur * aFurK'};`)
      .replace('#include <project_vertex>', merged ? GROOM_PROJECT + '\n#include <project_vertex>' : '#include <project_vertex>');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform vec3 uBack, uBody, uBelly, uMask;
${merged ? 'varying float vPart;' : 'uniform float uPart;'}
varying float vShell;
varying vec3 vFP;
varying vec3 vFN;
varying float vFcL;
${merged ? GROOM_FRAG_DECL : FUR_FRAG_DECL}
float fh(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
${FUR_CLOSE_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  ${merged ? 'float uPart = floor(vPart + 0.5);' : ''}
  // the strands: a cell of the surface a strand; past the first shell, only where it is long enough (WP-HUMANLABFIX: at the
  // close rungs finer, round and tapered, render/furClose.js)
  ${merged ? groomStrandPoint('220.0') : 'vec3 gP = vFP;'}
  vec3 q = floor(gP * 220.0);
  float len = fh(q);
  ${furCloseGlsl('gP', '220.0', 'vShell', 'q', 'len', 'if (vShell > 0.01 && len < vShell * 0.92 + 0.06) discard;', 'vFcL')}
  ${merged ? GROOM_DISCARD : ''}
  vec3 N = normalize(vFN);
  vec3 c = uBody;
  if (uPart < 0.5) c = mix(mix(uBelly, uBody, smoothstep(-0.7, -0.2, N.y)), uBack, smoothstep(0.25, 0.6, N.y));
  else if (uPart < 1.5) c = mix(uBody, uBelly, ${LEG.pale.toFixed(3)}) * ${LEG.shade.toFixed(3)}; // (rules fur.json dogLeg: dogLegColour)
  else if (uPart < 2.5) c = mix(uBody, uBack, smoothstep(0.2, 0.7, N.y) * 0.8);
  else if (uPart < 3.5) c = mix(uBack, uBody, 0.35);
  else c = uMask;
  // (each strand its own shade; darker at the root: in the shade of the others; WP-FURCLOSE2: the close rung's own shade and
  // root occlusion, render/furClose.js fcV, fcAo)
  c *= (0.82 + 0.3 * fcV(fh(q + 3.7))) * (0.55 + 0.45 * vShell + 0.1) * fcAo;
  ${merged ? GROOM_COLOUR : ''}
  diffuseColor.rgb = c;
}${merged ? GROOM_LIGHT.colour : '\nfloat furOut = vShell;'}`)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + (merged ? GROOM_LIGHT.light : FUR_FRAG_LIGHT));
  });
  m.customProgramCacheKey = () => (merged ? 'dog-fur-merged-v7' : 'dog-fur-v6');
  return m;
}

/**
 * A dog's nose leather (WP-FURCLOSE3; the lead's shot: a plain dark sphere; rules fur.json nose): the library's leather in
 * the figure's own colour (the eyes' dark material it shared: the mesh of that material that is not an eye). The code is
 * the creatures' one (WP-ANIMALTOOLS: the cats', big cats' and small animals' too): render/noseLeather.js. → the nose's
 * mesh (F.nose), or null where the figure has none such.
 */
export { noseLeather };

/** A part drawn furred: its skin and its shells (one instanced draw). */
function furred(geo, mat) {
  // (its own length share by vertex, aFurK: the face's short fur, render/furClose.js shortFaceFur)
  const g = furKAttribute(geo.clone());
  // (WP-FURCLOSE2: more shells between them close up, the first SHELLS as they were: render/furClose.js shellPlaces)
  const n = closeShellCount(SHELLS);
  g.setAttribute('aShell', new THREE.InstancedBufferAttribute(shellPlaces(SHELLS), 1));
  const m = new THREE.InstancedMesh(g, mat, n);
  const I = new THREE.Matrix4();
  for (let k = 0; k < n; k++) m.setMatrixAt(k, I);
  m.count = SHELLS;
  m.castShadow = true;
  m.receiveShadow = true;
  cullStatic(m, 1.7 * (mat.userData.fur?.furLen ?? 0.1) + 0.01); // (the shells stand off the part by the hair's length)
  return m;
}

/** The 📦 library object whose figure.glb is every dog's body (render/partFigures.js: one file, every breed a variant). */
export const DOG_FIGURE = 'creatures/animals/dog-shepherd';
/** The dogs' figure read (null while a page fetches it: DogRenderer waits; node reads it at once). */
export const dogFigure = () => partFigure(DOG_FIGURE);
/** Read it (a scene with dogs, the Rig's stand-in). → Promise. */
export const dogFigureReady = () => partFiguresReady([DOG_FIGURE]);

/**
 * A dog's figure: its parts in a hierarchy, the pivots the gaits turn. Its body is its file's (FEAT-200, PLAN3 GY:
 * public/library/objects/creatures/animals/dog-shepherd/figure.glb, its breed a variant: its ears' shape, its tail's carriage),
 * at its breed's withers × its size; its coat and fur its breed's (library/models/dog.json BREEDS: the look). null while the
 * figure is coming (a page: DogRenderer waits for it).
 */
export function buildDog(breed = 'shepherd', size = 1) {
  const fig = dogFigure();
  if (!fig) return null;
  const k = BREEDS[breed] ? breed : 'shepherd';
  const B = BREEDS[k];
  const s = (B.withers / 0.62) * size;
  const L = dogFurParts(B);
  const M = { trunk: furMaterial(B.coat, L.trunk, 0), leg: furMaterial(B.coat, L.leg, 1), head: furMaterial(B.coat, L.head, 2), tail: furMaterial(B.coat, L.tail, 3), muzzle: furMaterial(B.coat, L.muzzle, 4) };
  const { root, refs } = buildParts(fig, k, s, {
    material: (d) => (d.kind === 'fur' ? M[d.part] : d.kind === 'lib' ? mat(d.lib, d.opts) : new THREE.MeshStandardMaterial({ color: d.color, roughness: d.roughness, metalness: d.metalness })),
    part: (geo, m, N) => (N.fur ? furred(geo, m) : null),
  });
  const F = { ...refs, root, s, phase: 0, mats: Object.values(M) };
  // (WP-ANIMALHEADS: its face close up by the creatures' one code, the species' data: render/creatureFace.js, rules
  // creatureFace.json species.dog; WP-ANIMALHEADS2: its breed's own entry over it where there is one, 'dog:<breed>')
  shapeCreatureFace(F, 'dog:' + k);
  // (WP-HUMANLABFIX: its fur short round its eyes and its nose, so they show: render/furClose.js)
  shortFaceFur(F);
  // (WP-FURCLOSE3: its nose leather pebbled, the library's leather)
  noseLeather(F);
  closeCreatureFace(F, 'dog:' + k);
  // (its clips by keys, made in the Rig: rig/beastClips.js; kept under its breed, its rest held)
  F.clipKey = 'dog:' + k;
  bonesOf(F);
  // (its paws' toes and its dewclaws from its rig file's tables, its paws skinned to them; posed up close by the rung, at
  // their bind far off: render/creatureDigits.js, WP-CREATUREDIGITS)
  layQuadDigits(F, 'dog');
  return F;
}

/**
 * Its toes this frame (after its pose and its paws' ground fit; render/creatureDigits.js): up close each toe spread under
 * its weight, pushed off and curled as the paw swings by its stride's phase (its gait's offsets, DT.phases), its act's
 * pose (asleep curled); near its paws held whole; far nothing. dist: from the eye (null: none, the far rungs').
 */
export function poseDogDigits(F, d, dist, dt) {
  const rung = creatureRung('dog', dist);
  if (!digitsActive(F, rung)) return 0;
  const gait = F.gait && F.gait !== 'stand' && !d.dead ? F.gait : null;
  const legs = quadLegs(F, gait ? DT.phases[gait] : null, gait, CREATURE_DIGITS.quad.dog, (F.legState ??= {}));
  return stepDigits(F, rung, quadWant(F, 'dog', legs, d.dead ? 'lie' : d.anim ?? 'stand', !!d.asleep), dt);
}

const TAU = Math.PI * 2;
/**
 * The dog's gaits and tail: its rig file's tuning (public/examples/rigs/animals.rig.json dog, live; PLAN3 GY part 5): the
 * speeds it walks, trots and gallops from, the legs' phases (of the stride), the strides (× its withers), the legs'
 * swing, its tail's wag (rate, sweep) and its wag for joy.
 */
const DT = tuned('animals#dog');

/** Pose dog figure F for its state (anim, speed) at time t (dt since the last). */
export function poseDog(F, d, t, dt) {
  poseDogBy(F, d, t, dt);
  // (a clip of its own by keys for this act or its gait, made in the Rig: a gait by the stride's phase, so its feet stay
  // planted at any speed; in place of the built-in move, layered or added by its weight: rig/beastClips.js playClip)
  const K = clipOf(F, d.anim);
  if (K) playClip(F, K, t, null);
  // (its feet planted where they touch down, its legs reaching them: rig/beastClips.js footLock)
  footLock(F, F.gait && F.gait !== 'stand' && !d.dead ? d.speed ?? 0 : 0, dt);
}
function poseDogBy(F, d, t, dt) {
  const { body, neck, head, jaw, tongue, tail, legs, s } = F;
  const v = d.speed ?? 0;
  const gait = v < DT.walkFrom ? null : v < DT.trotFrom ? 'walk' : v < DT.gallopFrom ? 'trot' : 'gallop';
  F.gait = gait ?? 'stand';
  const anim = d.anim ?? 'stand';
  // (the stride's phase: by the distance covered)
  if (gait) F.phase = (F.phase + (v * dt) / ((gait === 'walk' ? DT.strideWalk : gait === 'trot' ? DT.strideTrot : DT.strideGallop) * s)) % 1;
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
  const wag = Math.sin(t * (anim === 'bark' ? DT.wagRateBark : DT.wagRate)) * (anim === 'sit' || anim === 'stand' ? DT.wagStill : DT.wagMoving);
  tail[0].rotation.z = wag;
  if (gait) {
    const O = DT.phases[gait];
    const amp = gait === 'walk' ? DT.swingWalk : gait === 'trot' ? DT.swingTrot : DT.swingGallop;
    for (const [id, L] of Object.entries(legs)) {
      const ph = TAU * ((F.phase + O[id]) % 1);
      const sw = Math.sin(ph);
      L.top.rotation.x = amp * sw * (L.front ? 1 : 0.9);
      // (the foot lifted on the way forward: the lower leg folds)
      const lift = Math.max(0, -Math.cos(ph)); // (forward: the top turning back, x falling; it was lifted on the way back, FEAT-208)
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
        // (its pant: the dog's tongue set's, FEAT-233 T9, people/body/tongueSet.js: the jaw's opening, a breath's period and depth)
        const P = creatureMotion('dog', 'pant');
        jaw.rotation.x = P.jaw + 0.32 * P.depth * Math.sin((2 * Math.PI * t) / P.period);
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
  if (M.fear > 0.3 && d.anim === 'stand' && (d.speed ?? 0) < DT.walkFrom) {
    F.body.position.y -= 0.12 * F.s * M.fear;
    F.body.rotation.x += 0.1 * M.fear;
    neck.rotation.x += 0.45 * M.fear;
  }
  // the head to the sound, standing or sitting
  if ((d.anim === 'stand' || d.anim === 'sit') && (d.speed ?? 0) < DT.walkFrom) neck.rotation.y = 0.55 * M.earYaw * M.alert;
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
    const f = 2 * Math.PI * (DT.joyWagHz + DT.joyWagHzMore * M.wag);
    tail[0].rotation.z = M.wag * DT.joyWag * Math.sin(t * f) + (1 - M.wag) * tail[0].rotation.z * (1 - M.tuck) * (1 - M.high * 0.7);
    for (let k = 1; k < tail.length; k++) {
      tail[k].rotation.z = M.wag * DT.joyWagTip * Math.sin(t * f - k * 0.9);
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
    // their coats' guard-hair cards close up by the tier (render/coatCards.js; FEAT-334): their share of its budget
    this.coatCards = new CoatCardRung(COAT_RULES.share.dogs);
    // a dog killed in play going limp on the dog's ragdoll, frozen at rest (render/beastLimp.js, WP-DOGLIMP): its own
    // till it shares the animals' (shareLimp: one cap, one physics world; their renderer steps it)
    this.limp = new BeastLimp();
    this.ownLimp = true;
  }
  /**
   * Its limp ones under the beasts' cap (render/view.js: the AnimalRenderer's BeastLimp, which it steps after the dogs
   * have been posed each frame; render/animals.js). The ones limp on its own dropped (posed as they were).
   */
  shareLimp(limp) {
    if (!limp || limp === this.limp) return;
    for (const F of this.figs.values()) this.limp.drop(F);
    this.limp = limp;
    this.ownLimp = false;
  }
  /** The tier's cards (src/files/rules/coats.json). */
  setTier(name) {
    this.coatCards.setTier(name);
  }
  /** The scene ready once the dogs' figure is in (render/sceneReady.js: a page fetches it). */
  filesReady(world) {
    return !world?.dogs?.length || (dogFigure(), partFigureSettled(DOG_FIGURE));
  }
  update(world, time, dt, eye = null) {
    const D = world?.dogs ?? [];
    const seen = new Set();
    const T = LIVE.animalLife ?? { mood: 40, twitch: 10, hackles: 20, face: 8 };
    const furred = [];
    // (the limp ones' physics on this world's voxels: the animals' renderer does the same when it is shared)
    if (!this.limp.world || this.limp.of$ !== world) this.limp.setWorld(world);
    for (const d of D) {
      let F = this.figs.get(d);
      if (!F) {
        F = buildDog(d.breed, d.size);
        if (!F) continue; // (its figure coming: drawn when it has)
        // (its rest frames kept for its ragdoll, before it is first posed: render/beastLimp.js, the parted map)
        F.limpAs = 'dog';
        this.limp.built(F, 'dog');
        mergeCreature(F); // (its parts drawn together: render/animals.js)
        this.parent.add(F.root);
        this.figs.set(d, F);
      }
      seen.add(d);
      F.root.visible = !d.dead || true;
      const dist = eye ? Math.hypot(eye.x - d.p[0], eye.y - d.p[1], eye.z - d.p[2]) : 0;
      // (killed in play: limp at once from the pose it was in, its parts its ragdoll's, then frozen where it lies; else
      // (out of range, past the beasts' cap, dead from the start) on its side as before: render/beastLimp.js, WP-DOGLIMP)
      const limp = this.limp.of(F, d, dist, dt);
      if (limp === 'limp' || limp === 'frozen') {
        updateCreatureFur(F, dt, d.wx);
        furred.push({ F, dog: d, d: dist, size: d.size ?? 1, length: 1.2 * (d.size ?? 1) });
        continue;
      }
      F.root.position.set(d.p[0], d.p[1], d.p[2]);
      F.root.rotation.set(d.dead ? Math.PI / 2 : 0, d.yaw ?? 0, 0, 'YXZ');
      // (a gait or a clip previewed in Edit world, editor/creatureGaits.js: on its own clock, at its rate)
      const pv = d.preview, pdt = pv ? dt * (pv.rate ?? 1) : dt, pt = pv ? (pv.t = (pv.t ?? 0) + pdt) : time;
      poseDog(F, d.dead ? { anim: 'lie', speed: 0 } : d, pt, pdt);
      // its mood, close up by the tier (sim/animalLife.js; render/quality.js TIER_SECTIONS.animalLife)
      // (its paws on the ground under them at the close rungs (the animals' by its distance: animalLod; the rules' lod.parted,
      // WP-ANIM3): a slope, a step; rig/beastGround.js groundParted, its legs within the dog's rig's ranges)
      // (within the tier's close range of the eye, WP-HANDLOD: F.fitDist; no eye: none)
      F.fitDist = eye ? dist : null;
      // (WP-FURCLOSE2: its fur's shells between the far rungs' close up: render/furClose.js shellsAt)
      for (const m of F.shells ?? []) setShellCount(m, shellsAt(SHELLS, eye ? dist : null));
      groundParted(F, d.dead ? { dead: true } : d, groundProbeOf(world), pdt, eye ? animalLod(dist) : null);
      // (its toes up close by its rung: render/creatureDigits.js, WP-CREATUREDIGITS)
      poseDogDigits(F, d, eye ? dist : null, pdt);
      // (its nose leather at the close rungs only, fur.json nose.lodMax: render/noseLeather.js, WP-ANIMALFIX)
      noseLeatherLod(F, eye ? animalLod(dist) : 0);
      // (WP-ANIMALHEADS: its close face at the close rungs only, its pupils by the light: render/creatureFace.js)
      // (WP-ANIMALFACE2: and by its mood, d.mood: wide in fear or barking, narrower lying calm)
      if (F.face) creatureFaceLod(F, eye ? animalLod(dist) : 0), creatureFaceMood(F, d, dt), creatureFaceLight(F, dt);
      poseDogMood(F, d.dead ? { p: d.p } : d, time, { mood: dist < T.mood, twitch: dist < T.twitch, hackles: dist < T.hackles, face: dist < T.face });
      // (its collar, harness and lead, its kit's, fitted to its breed: render/animalTack.js, FEAT-461)
      if (wearTack(F, d)) updateTack(F, d, { rung: eye ? animalLod(dist) : 0, dist });
      // (its groom, render/furGroom.js: its coat by the brushes; the wind and its motion through it; the weather, d.wx)
      if (F.groomed !== (d.groom ?? null)) applyDogGroom(F, d);
      updateCreatureFur(F, dt, d.wx);
      furred.push({ F, dog: d, d: dist, size: d.size ?? 1, length: 1.2 * (d.size ?? 1) });
    }
    // (its own limp ones stepped, their bones set, the still ones frozen; shared: the animals' renderer steps them)
    if (this.ownLimp) this.limp.step(dt);
    // (the near ones' coat cards: by its breed's coat in its entry, FEAT-334)
    this.coatStats = this.coatCards.apply(furred, (F, e) => coatsRead() && buildMergedCards(F, creatureRegions('dog', { species: 'dog', breed: e.dog.breed, coat: e.dog.breed, size: e.dog.size }, e.dog.groom ?? null, { BREEDS: DOG_BREEDS }), 31));
    for (const [d, F] of this.figs)
      if (!seen.has(d)) {
        this.limp.drop(F);
        dropTack(F); // (its tack's geometries shared: out before the rest is disposed)
        this.parent.remove(F.root);
        F.root.traverse((o) => o.geometry?.dispose());
        this.figs.delete(d);
      }
  }
}
