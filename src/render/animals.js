import { LIVE } from './quality.js';
import * as THREE from 'three';
import { mat } from './materials.js';
import { SPECIES, COATS } from '../files/creatures.js';
import { libraryId } from '../objects/libraryIds.js';
import { gaitOf, slither, wingbeat } from '../sim/animals.js';
import { tuned } from '../rig/rigTuning.js';
import { lod as detail } from './lod.js';
import { buildBeast, poseBeast, beastFigure, beastFiguresReady, BEAST_SPECIES, setBeastGroom } from './beasts.js';
import { buildFittedBeast, fittedEntry } from './fittedBeast.js';
import { GROOM_VERT_DECL, GROOM_FRAG_DECL, groomVertex, GROOM_PROJECT, groomStrandPoint, GROOM_DISCARD, GROOM_COLOUR, GROOM_LIGHT, groomUniforms, groomAttributes, updateCreatureFur, applyCreatureGroom } from './furGroom.js';
import { patchShader } from './shaderPatch.js';
import { groomPresetOf } from '../sim/groomPresets.js';
import { setFurMood, groomShellDepth } from './furGroom.js';
import { furShadow } from './furShadow.js';
import { cullStatic, cullDynamic, cullSkinned, occludee } from './culling.js';
import { FeatherRenderer, plumageOf, maleOf } from './feathers.js';
import { CoatCardRung, buildMergedCards, buildBeastCards, creatureRegions, coatsRead, dropCoatCards } from './coatCards.js';
import { COAT_RULES } from '../sim/coatCards.js';
import { CREATURE_WX, FUR_VERT_DECL, FUR_FRAG_DECL, FUR_FRAG_LIGHT, furVertTan, furUniforms, COAT_PATTERN_GLSL } from './furShade.js';
import { kindLookMax } from '../sim/neckTurn.js';
import { preenStroke, BIRD_PREEN, BIRD_SWIM } from '../sim/birdLife.js';
// (FEAT-360: a bird's head turned looking round: its kind's look, its species' own; by species, once)
const GLANCE = new Map();
const birdGlance = (sp) => {
  if (!GLANCE.has(sp)) {
    const L = kindLookMax('animals#bird', sp);
    GLANCE.set(sp, L.yaw * (L.glance ?? 0.44));
  }
  return GLANCE.get(sp);
};
import { bonesOf, clipOf, clipFor, playClip, footLock } from '../rig/beastClips.js';
import { groundBeast, groundParted } from '../rig/beastGround.js';
import { groundProbeOf } from '../operator/groundIK.js';
import { rigBone, bonesLocal, bonesFromLocal, bonesWorld } from './boneRig.js';
import { partFigure, partFiguresReady, partFigureSettled, buildParts, lin } from './partFigures.js';
import { creatureTongueAt, motionLength, tongueSet, CREATURE_TONGUES } from '../people/body/tongueSet.js';
import { BeastLimp } from './beastLimp.js';
import { wearTack, updateTack, dropTack } from './animalTack.js';
import { noseLeather, noseLeatherLod } from './noseLeather.js';
import { shapeCreatureFace, closeCreatureFace, creatureFaceLod, creatureFaceLight, creatureFaceMood, creatureFaceBlink, moodPupil, pupilScale } from './creatureFace.js';
import { layQuadDigits, layBirdDigits, stepDigits, digitsActive, creatureRung, quadLegs, quadWant, birdWant, hoofWant, CREATURE_DIGITS } from './creatureDigits.js';
import { FUR_CLOSE_GLSL, FUR_CLOSE, FC_U, furCloseGlsl, furCloseMaterial, furKAttribute, shortFaceFur, shellPlaces, closeShellCount, shellsAt, setShellCount } from './furClose.js';
const _tmo = { out: 0, up: 0, side: 0, flicker: 0, jaw: 0, done: false };

/**
 * Animals drawn (library/models/animal.json; sim/animals.js w.animals), in fur as the working dog is
 * (render/dogs.js): a body of parts in a hierarchy (the chest, the loins, the rump, the neck, the
 * head with its muzzle, jaw, ears and eyes, the tail in pieces, four legs of two pieces and a paw),
 * each part drawn again a few millimetres further out each time (shells, instanced), strands where
 * a noise is over a threshold rising with the shell. The coat's pattern in the fragment shader: a
 * tabby's mackerel stripes, a tiger's narrow broken black ones, a leopard's rosettes, the white of a
 * belly and a chin; the stripes run on across the parts (each knows where it sits along the body)
 * and ring the legs and the tail. A lion's mane, long and dark; a squirrel's bushy tail curled up
 * over its back, its ear tufts; a rabbit's long ears and its white scut.
 *
 * Their gaits by their speed (sim/animals.js gaitOf): a cat's walk (lateral sequence), trot
 * (diagonal pairs), run (a rotary gallop, the spine flexing: a bound); a squirrel's bounds (the
 * hind feet together, then the fore), a rabbit's hops. Their acts: stalk (low, slow, the head
 * level with the back), crouch (the rear wiggling, the tail's tip twitching), pounce (stretched
 * out in the air, fore paws reaching), jump (up onto something), sit, lie, groom (a paw licked and
 * drawn over the face), the tail flicked; a squirrel sitting up on its haunches to eat, climbing a
 * trunk (head up; down head first), clinging; a rabbit sitting up with its ears up, thumping,
 * frozen flat with its ears back, grazing.
 *
 * A cat's mood (sim/animalLife.js a.mood; PLAN3 FE), close up by the tier (render/quality.js
 * TIER_SECTIONS.animalLife): its ears turned to a sound and pricked, flattened out to the sides in
 * fear or anger, twitching; its tail held high, lashing, tucked; at bay its back arched, side-on, its
 * fur up and its tail bushed (render/furGroom.js setFurMood); its pupils wide in fear, its eyes
 * narrowed content, shut asleep. Asleep any of them lies with its head down; one gone for the
 * winter or away (hibernating, migrated, a bat in its roost: a.dormant) is not drawn.
 */
const SHELLS = 8;
const TAU = Math.PI * 2;

const ssJ = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mixC = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
/**
 * An animal's fur colour (linear rgb) at a part (0 trunk, 1 leg, 2 head, 3 tail, 4 muzzle, 5 mane, 6 pale) and a normal's y,
 * as its shader has it but for its pattern (WP-FURCLOSE2: its fringe's fins, render/coatCards.js). U: the material's uniforms.
 */
export function animalFurColour(U, part, ny) {
  const c = (k) => U[k].value.toArray();
  let out = part > 4.5 && part < 5.5 ? c('uMane') : c('uBase');
  const belly = part < 0.5 ? 1 - ssJ(-0.6, -0.15, ny) : part < 1.5 ? 0.15 : part > 3.5 && part < 4.5 ? 0.85 : 0;
  out = mixC(out, c('uBelly'), belly);
  return part > 5.5 ? c('uMane') : out;
}

/** The fur: shells, strands, the coat's pattern. part: 0 trunk, 1 leg, 2 head, 3 tail, 4 muzzle (pale), 5 mane, 6 pale (a scut, an ear's inside). */
function furMaterial(coat, furLen, part, { s = 1, density = 260, axis = 0, off = 0 } = {}, merged = false) {
  // merged (mergeCreature): one material for all of a creature's fur, each part's own values
  // (the fur's length, the part, its scale, the strands' density, the pattern's axis and offset)
  // from its vertices (aFurA, aFurB) where they were uniforms
  const PER_PART = 'uniform float uPart, uS, uDensity, uAxis, uOff;';
  const U = {
    uFur: { value: furLen },
    uBase: { value: new THREE.Color(...coat.base) },
    uStripe: { value: new THREE.Color(...coat.stripe) },
    uBelly: { value: new THREE.Color(...coat.belly) },
    uMane: { value: new THREE.Color(...(coat.mane ?? coat.tail ?? coat.belly)) },
    uPattern: { value: coat.pattern ?? 0 },
    uPart: { value: part },
    uS: { value: s },
    uDensity: { value: density },
    uAxis: { value: axis },
    uOff: { value: off },
    // (merged: its groom by vertex, sim/groom.js; the weather, the wind, the highlight: render/furGroom.js)
    ...(merged ? groomUniforms(coat.stripe) : {}),
    // (parted: the highlight along the strand too, as the merged coat's: furShade.js FUR_FRAG_LIGHT, rules fur.json close.kk)
    ...(merged ? {} : furUniforms(FUR_CLOSE.kk)),
  };
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.93 });
  // (WP-FURCLOSE2: the close strands' soft edges, alpha to coverage where there are samples: render/furClose.js)
  furCloseMaterial(m);
  m.userData.fur = { coat, furLen, part, s, density, axis, off };
  // (its uniforms, read by its WebGPU port too: render/tslFur.js furShellNode, WP-WGPU3A)
  m.userData.furU = U;
  // (its fringe's fins' colour, WP-FURCLOSE2: render/coatCards.js)
  m.userData.finColour = (p, ny) => animalFurColour(U, p, ny);
  // (its shells' shadow as drawn on the tiers that cast the fur's: render/furShadow.js, WP-FUR)
  if (merged) m.userData.furDepth = () => groomShellDepth(U, 0.3, 'animal');
  patchShader(m, 'animals:56', (sh) => {
    Object.assign(sh.uniforms, U, FC_U);
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        merged
          ? '#include <common>\nattribute float aShell;\nattribute vec4 aFurA;\nattribute vec2 aFurB;\nvarying vec4 vFurA;\nvarying vec2 vFurB;\nvarying float vShell;\nvarying vec3 vFP;\nvarying vec3 vFN;\nvarying float vFcL;\n' + GROOM_VERT_DECL
          : '#include <common>\nattribute float aShell;\nattribute float aFurK;\nuniform float uFur;\nvarying float vShell;\nvarying vec3 vFP;\nvarying vec3 vFN;\nvarying float vFcL;\n' + FUR_VERT_DECL,
      )
      .replace('#include <begin_vertex>', `#include <begin_vertex>
${merged ? 'float uFur = aFurA.x;\nvFurA = aFurA;\nvFurB = aFurB;' : ''}
vShell = aShell;
vFP = position;
vFN = normal;
// (the shells out along the normal, drooping a little towards their tips)
${merged ? groomVertex(0.3) : 'transformed += normal * aShell * uFur * aFurK;\ntransformed.y -= aShell * aShell * uFur * 0.3 * aFurK;\n' + furVertTan('normal - vec3(0.0, 0.6 * aShell, 0.0)')}
// (WP-FURCLOSE3: the fur's length here, for the close rung's short coat: render/furClose.js)
vFcL = ${merged ? 'gFur' : 'uFur * aFurK'};`)
      .replace('#include <project_vertex>', merged ? GROOM_PROJECT + '\n#include <project_vertex>' : '#include <project_vertex>');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform vec3 uBase, uStripe, uBelly, uMane;
uniform float uPattern;
${merged ? 'varying vec4 vFurA;\nvarying vec2 vFurB;\n' + GROOM_FRAG_DECL : PER_PART + '\n' + FUR_FRAG_DECL}
varying float vShell;
varying vec3 vFP;
varying vec3 vFN;
varying float vFcL;
float fh(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float vn(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(fh(i), fh(i + vec3(1, 0, 0)), f.x), mix(fh(i + vec3(0, 1, 0)), fh(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(fh(i + vec3(0, 0, 1)), fh(i + vec3(1, 0, 1)), f.x), mix(fh(i + vec3(0, 1, 1)), fh(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float worley(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  float d = 1.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 o = vec3(float(x), float(y), float(z));
    vec3 r = o + vec3(fh(i + o), fh(i + o + 1.3), fh(i + o + 2.7)) * 0.8 - f;
    d = min(d, dot(r, r));
  }
  return sqrt(d);
}
${COAT_PATTERN_GLSL}
${FUR_CLOSE_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  ${merged ? 'float uPart = floor(vFurA.y + 0.5), uS = vFurA.z, uDensity = vFurA.w, uAxis = vFurB.x, uOff = vFurB.y;' : ''}
  // the strands: a cell of the surface a strand; past the first shell, only where it is long enough
  ${merged ? groomStrandPoint('uDensity') : 'vec3 gP = vFP;'}
  vec3 q = floor(gP * uDensity);
  float len = fh(q);
  // (strands finer than a pixel: no outer shells, no speckle)
  float fineS = smoothstep(0.35, 1.1, length(fwidth(vFP * uDensity)));
  // (WP-HUMANLABFIX: at the close rungs finer, round and tapered strands, render/furClose.js; else as they were)
  ${furCloseGlsl('gP', 'uDensity', 'vShell', 'q', 'len', 'if (vShell > 0.01 && (len < vShell * 0.92 + 0.06 || vShell > 1.05 - fineS)) discard;', 'vFcL')}
  ${merged ? GROOM_DISCARD : ''}
  vec3 N = normalize(vFN);
  vec3 P = vFP / uS; // (in the body's own units: the pattern the same on a cat and a tiger)
  float along = (uAxis < 0.5 ? P.z : P.y) + uOff;
  vec3 c = uBase;
  if (uPart > 4.5 && uPart < 5.5) c = uMane;
  // (the coat's pattern and its pale belly: furShade.js COAT_PATTERN_GLSL, its coat cards' and fins' too, WP-ONELOOK)
  c = mix(c, uStripe, coatStripe(P, along, uPart, N.y, uPattern));
  c = mix(c, uBelly, coatBelly(uPart, N.y));
  if (uPart > 5.5) c = uMane;
  // (each strand its own shade; darker at the root; WP-FURCLOSE2: the close rung's own shade and root occlusion,
  // render/furClose.js fcV, fcAo)
  c *= (0.82 + 0.3 * fcV(fh(q + 3.7))) * (0.55 + 0.45 * vShell + 0.1) * fcAo;
  ${merged ? GROOM_COLOUR : ''}
  diffuseColor.rgb = c;
}${merged ? GROOM_LIGHT.colour : '\nfloat furOut = vShell;'}`)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + (merged ? GROOM_LIGHT.light : FUR_FRAG_LIGHT));
  });
  m.customProgramCacheKey = () => (merged ? 'animal-fur-merged-v8' : 'animal-fur-v6');
  return m;
}

/** A part drawn furred: its skin and its shells (one instanced draw). */
function furred(geo, mat, shadow = true) {
  // (its own length share by vertex, aFurK: the face's short fur, render/furClose.js shortFaceFur)
  const g = furKAttribute(geo.clone());
  // (WP-FURCLOSE2: more shells between them close up, the first SHELLS as they were: render/furClose.js shellPlaces)
  const n = closeShellCount(SHELLS);
  g.setAttribute('aShell', new THREE.InstancedBufferAttribute(shellPlaces(SHELLS), 1));
  const m = new THREE.InstancedMesh(g, mat, n);
  const I = new THREE.Matrix4();
  for (let k = 0; k < n; k++) m.setMatrixAt(k, I);
  m.count = SHELLS;
  m.castShadow = shadow;
  m.receiveShadow = true;
  // (the shells stand off the part by the hair's length, and droop: render/culling.js)
  cullStatic(m, 1.7 * (mat.userData.fur?.furLen ?? 0.1) + 0.01);
  return m;
}
const DARK = new THREE.MeshStandardMaterial({ color: 0x0a0807, roughness: 0.35 });
const PINK = new THREE.MeshStandardMaterial({ color: 0xb85a62, roughness: 0.55 });
const eyeMat = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.15, emissive: c, emissiveIntensity: 0.15 });

/** A part's plain material from its figure's description (render/partFigures.js): a colour, a library material. */
function plainOf(d) {
  if (d.kind === 'lib') return mat(d.lib, d.opts);
  return new THREE.MeshStandardMaterial({ color: d.color, roughness: d.roughness, metalness: d.metalness, ...(d.side ? { side: d.side } : {}), ...(d.emissive ? { emissive: d.emissive, emissiveIntensity: d.emissiveIntensity } : {}) });
}

/** The 📦 library object whose figure.glb a species of parts is (render/partFigures.js; FEAT-200, PLAN3 GY). */
/** The library object whose figure.glb a species of parts is drawn from (a cat, a small one, a bird, a snake), or undefined. */
export const partsFigureOf = (sp) => PARTS_FIGURES[sp] ?? (SPECIES[sp]?.kind === 'bird' ? birdFigureId(sp) : SPECIES[sp]?.kind === 'snake' ? snakeFigureId(sp) : undefined);
export const PARTS_FIGURES = { cat: 'creatures/animals/cat', tiger: 'creatures/animals/cat', leopard: 'creatures/animals/cat', lion: 'creatures/animals/cat', squirrel: 'creatures/animals/squirrel', rabbit: 'creatures/animals/rabbit', mouse: 'creatures/animals/mouse' };

/**
 * A cat (a house cat, a tiger, a leopard, a lion), a squirrel, a rabbit or a mouse: a body of parts, its file's
 * (public/library/objects/<PARTS_FIGURES[sp]>/figure.glb: render/partFigures.js). A cat in units of its shoulder
 * height (the body low-slung and long, the head round, the ears small and rounded: a house cat's head bigger, its
 * ears pointed; the tail long in six pieces, the paws broad; a lion's mane); the tiger and the leopard one shape, their
 * coats their looks. A squirrel or a rabbit in metres × its size (a small round body over big hind legs; a squirrel's
 * bushy tail curling up over its back and its tufted ears, a red one's; a rabbit's long ears and its white scut); a
 * mouse (its long bare tail in eight pieces). Its coat's fur (the shells, the strands, its pattern) its look
 * (library/models/animal.json COATS): the file keeps each part's fur as its part, length, density and the pattern's axis.
 * null while its figure is coming (render/animals.js waits for it).
 */
function buildParted(sp, coatName, size) {
  const fig = partFigure(PARTS_FIGURES[sp]);
  if (!fig) return null;
  const S = SPECIES[sp];
  const coat = COATS[coatName] ?? COATS[S.coats[0]];
  // (a coat it has not: its default coat's colours, the shape of no coat of its own: a squirrel's ear tufts are a red one's)
  const key = fig.data.variants[`${sp}|${coatName}`] ? `${sp}|${coatName}` : `${sp}|*`;
  const x = S.kind === 'feline' ? S.shoulder * size : size;
  const { root, refs } = buildParts(fig, key, x, {
    material: (d) =>
      d.kind === 'fur'
        ? furMaterial(coat, lin(d.len, x), d.part, { s: lin(d.s, x), density: d.density, axis: d.axis, off: d.off })
        : plainOf(d),
    part: (geo, m, N) => (N.fur ? furred(geo, m, !!N.cs) : null),
  });
  const F = { ...refs, root, phase: 0 };
  // (WP-ANIMALHEADS, FEAT-470: its head and muzzle shaped as its species' (finer, the whisker pads, the philtrum), its ears'
  // fronts pale: render/creatureFace.js, rules creatureFace.json; a species not named there as it was)
  shapeCreatureFace(F, sp);
  // (WP-HUMANLABFIX: its fur short round its eyes and its nose, so they show: render/furClose.js)
  shortFaceFur(F);
  // (WP-ANIMALTOOLS, FEAT-466: its nose leather pebbled as the dog's, the species' numbers: render/noseLeather.js, fur.json
  // nose.species; a species not named there keeps its plain nose)
  noseLeather(F, sp);
  // (WP-ANIMALHEADS: its face close up: the nose leather's shape and nostrils, the eyes' iris under a cornea, the pupils a
  // slit by the light, the whiskers, the lips; at the close rungs only: render/creatureFace.js)
  closeCreatureFace(F, sp);
  // (a big cat's toes, claws and dewclaws from its rig file's tables, its paws skinned to them: render/creatureDigits.js,
  // WP-CREATUREDIGITS; the rules' quad.species say which)
  const qk = CREATURE_DIGITS.quad.species[sp];
  if (qk && S.kind === 'feline') layQuadDigits(F, qk);
  return F;
}

export function buildAnimal(species = 'cat', coat, size = 1, a = {}) {
  const F = buildAnimalFig(species, coat, size, a);
  // (a body read from its file that has not come yet: render/beasts.js; built when it has)
  if (!F) return null;
  // (its clips by keys, made in the Rig: rig/beastClips.js; kept under its body's entry or its species, its rest held)
  F.clipKey ??= F.fitted ? 'entry:' + F.fitted : 'species:' + species;
  F.species ??= species;
  bonesOf(F);
  return F;
}
function buildAnimalFig(species, coat, size, a) {
  const S = SPECIES[species] ?? SPECIES.cat;
  // (a body of its own: a rigged object of the library, a camel; render/fittedBeast.js)
  // (a fox's too, FEAT-215: a 📦 Red fox placed moves as a fox, not a deer)
  const E = S.kind === 'ungulate' || S.kind === 'fox' ? fittedEntry(a) : null;
  if (E) return buildFittedBeast(E, species, size, a);
  // (the hoofed and the fox: skinned bodies, render/beasts.js)
  if (S.kind === 'ungulate' || S.kind === 'fox') return buildBeast(species, coat, size, a);
  if (S.kind === 'snake') return buildSnake(species, coat, size);
  if (S.kind === 'bird') return buildBird(species, coat, size, a);
  return buildParted(SPECIES[species] ? species : 'cat', coat, size);
}
/** Beyond how far (m) from the camera each kind is not drawn at all (× the square root of its size). */
const HIDE_AT = { feline: 110, squirrel: 60, rabbit: 70, mouse: 30, snake: 40, bird: 140, ungulate: 240, fox: 110 };

/**
 * The cats' and small ones' gaits (PLAN3 GY part 5): their rig file's tuning (public/examples/rigs/animals.rig.json
 * parted, live): the legs' phase offsets per gait (phases, of the stride 0..1), the strides (stride<Gait>, × the
 * animal's size; a cat's its own, catStride<Gait>), each kind's legs' swing (rad), a cat's paws' lift on the way
 * forward (catFold, its lower legs' fold × the swing: FEAT-208, its stride and lift tuned so its feet can be planted)
 * and its hind legs' fold kept on the move.
 */
const PT = tuned('animals#parted');
// (a cat's own stride where it has one: catStride<Gait>, × its shoulder)
const strideOf = (g, cat = false) => (cat && PT[`catStride${g[0].toUpperCase()}${g.slice(1)}`]) || PT[`stride${g[0].toUpperCase()}${g.slice(1)}`];

function resetPose(F) {
  const { body, neck, head, jaw, tail, legs, rest } = F;
  body.position.set(0, rest.bodyY, 0);
  body.rotation.set(0, 0, 0);
  neck.rotation.set(rest.neck, 0, 0);
  head.rotation.set(0, 0, 0);
  jaw.rotation.x = 0;
  if (F.tongue) F.tongue.visible = false;
  for (const L of Object.values(legs)) {
    L.top.rotation.set(L.front || rest.hindTop == null ? 0 : rest.hindTop, 0, 0);
    L.low.rotation.set(L.front || rest.hindLow == null ? 0 : rest.hindLow, 0, 0);
  }
  for (const t of tail) t.rotation.set(0, 0, 0);
}

/** The legs swung by the gait's phase (amp the swing; fold the lower leg's fold on the way forward, × the swing). */
function swingLegs(F, gait, amp, sm = 1, fold = 0.9) {
  const O = PT.phases[gait] ?? PT.phases.walk;
  for (const [id, L] of Object.entries(F.legs)) {
    const ph = TAU * ((F.phase + O[id]) % 1);
    const base = L.front || F.rest.hindTop == null ? 0 : F.rest.hindTop * sm;
    const lowBase = L.front || F.rest.hindLow == null ? 0 : F.rest.hindLow * sm;
    L.top.rotation.x = base + amp * Math.sin(ph) * (L.front ? 1 : 0.9);
    const lift = Math.max(0, -Math.cos(ph)); // (forward: the top turning back, x falling; it was lifted on the way back, FEAT-208)
    L.low.rotation.x = lowBase + (L.front ? -fold : fold) * lift * amp;
  }
}

/** Pose figure F for animal a (its anim, speed, pitch) at time t (dt since the last). */
export function poseAnimal(F, a, t, dt) {
  poseAnimalBy(F, a, t, dt);
  // (its gait now, for a clip saved under it: rig/beastClips.js clipOf)
  F.gait = gaitOf(F.species ?? a.species, a.speed ?? 0, a);
  // (a clip of its own by keys for this act or its gait, made in the Rig: over the built-in move, a gait by the stride's
  // phase so its feet stay planted at any speed; in place of it, layered or added by its weight: rig/beastClips.js playClip)
  // (a bird flapping: its 'wingbeat' clip by the wingbeat's phase, else one for its act)
  const K = (F.flapping && !F.noClips ? phased(clipFor(F.clipKey, 'wingbeat')) : null) ?? clipOf(F, a.anim);
  if (K) {
    playClip(F, K, t, null);
    // (a clip of its own: its feet down by how low they are, not by the built-in gait's: rig/beastClips.js footLock)
    F.downOn = false;
    // (a snake's spine: its bones' places again down the chain from the keys, layered over its track's wave)
    if (F.boneOrder) {
      bonesFromLocal(F.boneOrder);
      bonesWorld(F.boneOrder, F.root);
    }
  }
  // (its feet planted where they touch down, its legs reaching them: rig/beastClips.js footLock)
  if (F.gait !== 'stand' && (a.anim ?? 'move') === 'move' && !a.dead && F.kind !== 'snake' && F.kind !== 'bird') footLock(F, a.speed ?? 0, dt);
  else if (F._fl) footLock(F, 0, dt);
}
function poseAnimalBy(F, a, t, dt) {
  if (F.beast) return poseBeast(F, a, t, dt);
  if (F.kind === 'snake') return poseSnake(F, a, t, dt);
  if (F.kind === 'bird') return poseBird(F, a, t, dt);
  const v = a.speed ?? 0;
  const gait = gaitOf(a.species, v);
  const anim = a.anim ?? 'stand';
  if (gait !== 'stand') F.phase = (F.phase + (v * dt) / (strideOf(gait, F.kind === 'feline') * (F.strideScale ?? Math.max(0.05, F.kind === 'feline' ? F.s : 0.25 * F.s)))) % 1;
  resetPose(F);
  if (F.ears) for (const e of F.ears) e.rotation.x = 0;
  if (F.kind === 'feline') poseFeline(F, a, anim, gait, t), poseCatMood(F, a, t, F.moodL ?? MOOD_ALL);
  else if (F.kind === 'mouse') poseMouse(F, a, anim, gait, t);
  else if (F.kind === 'squirrel') poseSquirrel(F, a, anim, gait, t);
  else poseRabbit(F, a, anim, gait, t);
}

const MOOD_ALL = { mood: true, twitch: true, hackles: true, face: true };
const MOOD_NEAR = { mood: 40, twitch: 10, hackles: 20, face: 8 };
/**
 * A cat's mood shown (sim/animalLife.js a.mood): L { mood, twitch, hackles, face } what is drawn at
 * its distance by the tier (render/quality.js TIER_SECTIONS.animalLife).
 */
export function poseCatMood(F, a, t, L) {
  const M = a.mood;
  const { catEars, tail, body, neck, legs, trunk, eyes, pupils, s } = F;
  for (let k = 0; k < 3; k++) [trunk.chest, trunk.loin, trunk.rump][k].position.y = trunk.y[k];
  trunk.chest.rotation.x = trunk.rump.rotation.x = 0;
  if (a.asleep && (a.anim === 'lie' || !a.anim)) neck.rotation.x = 0.25; // (asleep: the head down)
  if (!M || !L.mood) {
    for (const e of catEars) e.m.rotation.set(0, 0, e.rz);
    for (const e of eyes) e.scale.set(1, a.asleep ? 0.1 : 1, 1);
    // (WP-ANIMALHEADS: × the light at its eyes close up, render/creatureFace.js creatureFaceLight; WP-ANIMALHEADS2: by its
    // kind, a big cat's round pupil larger all round, never past the iris: pupilScale)
    for (const p of pupils) pupilScale(F, p, F.pupilWide ?? 1, a.asleep);
    if (F.furUp || F.bushUp) (F.furUp = F.bushUp = 0), setFurMood(F, 0, 0);
    for (const sg of tail) sg.children[0]?.isMesh && sg.children[0].scale.set(1, 1, 1);
    return;
  }
  // the ears: to the sound, pricked; flattened out to the sides and back (fear, anger); a twitch now and then
  const seed = a.seed ?? 0.3;
  for (const e of catEars) {
    const yaw = M.earYaw * (e.x * M.earYaw < 0 ? 1 : 0.6) * (1 - M.flat);
    let z = e.rz - e.x * (0.9 * M.flat + 0.2 * M.droop);
    if (L.twitch) {
      const ph = (t * 0.27 + e.x * 0.23 + seed + 4) % 1;
      if (ph < 0.035) z += e.x * 0.4 * Math.sin((ph / 0.035) * Math.PI);
    }
    e.m.rotation.set(0.15 * M.prick - 0.7 * M.flat, yaw, z);
  }
  // the tail: lashing (anger, a hunter's stalk), held high (alert, at ease walking), tucked (fear)
  if (M.lash > 0.05) {
    const f = 4 + 5 * M.anger;
    tail[0].rotation.z = M.lash * 0.45 * Math.sin(t * f);
    for (let k = 1; k < tail.length; k++) tail[k].rotation.z = M.lash * 0.3 * Math.sin(t * f - k * 0.6);
  }
  if (M.tuck > 0.05 && M.arch < 0.3) {
    tail[0].rotation.x += (0.05 - tail[0].rotation.x) * M.tuck;
    for (let k = 1; k < tail.length; k++) tail[k].rotation.x += 0.3 * M.tuck;
  }
  // at bay: the back arched, the legs straight and stiff, side-on, the tail up in an arch, all its fur up
  const A = M.arch;
  if (A > 0.05) {
    body.rotation.x *= 1 - A;
    body.rotation.y = 0.45 * A;
    body.position.y = F.rest.bodyY * (1 + 0.28 * A);
    trunk.loin.position.y = trunk.y[1] + 0.3 * s * A;
    trunk.chest.position.y = trunk.y[0] + 0.08 * s * A;
    trunk.rump.position.y = trunk.y[2] + 0.1 * s * A;
    trunk.chest.rotation.x = -0.5 * A;
    trunk.rump.rotation.x = 0.5 * A;
    for (const Lg of Object.values(legs)) (Lg.top.rotation.x *= 1 - A), (Lg.low.rotation.x *= 1 - A);
    neck.rotation.x += (0.05 - neck.rotation.x) * A;
    neck.rotation.y = -0.5 * A; // (its face to what it faces, side-on)
    tail[0].rotation.x += (2.5 - tail[0].rotation.x) * A;
    for (let k = 1; k < tail.length; k++) tail[k].rotation.x += ((k >= 3 ? -0.45 : 0.1) - tail[k].rotation.x) * A;
  }
  // (a cat's fur short and fine: raised it stands out several times its length; its tail bushed thick)
  const up = L.hackles ? M.hackles * 2.5 : 0;
  const bush = L.hackles ? Math.max(M.arch, M.hackles * 0.6) * 1.5 : 0;
  for (let k = 0; k < tail.length; k++) {
    const m = tail[k].children[0];
    if (m?.isMesh) m.scale.set(1 + 0.9 * bush, 1, 1 + 0.9 * bush);
  }
  if (Math.abs(up - (F.furUp ?? 0)) > 0.02 || Math.abs(bush - (F.bushUp ?? 0)) > 0.02) (F.furUp = up), (F.bushUp = bush), setFurMood(F, up, bush);
  // the eyes: shut asleep, narrowed content, wide in fear; the pupils wide in fear or the dark of a hunt, slits at ease
  const open = L.face ? 0.1 + 0.9 * M.eyes : a.asleep ? 0.1 : 1;
  for (const e of eyes) e.scale.set(1, open, 1);
  // (WP-ANIMALFACE2: by its pupil's kind, creatureFace.json mood.pupil: a cat's slit to a disc in fright, narrower calm)
  const wide = L.face ? moodPupil(F.face?.rules ?? null, M) : 1;
  for (const p of pupils) pupilScale(F, p, wide * (F.pupilWide ?? 1), a.asleep);
}

function poseFeline(F, a, anim, gait, t) {
  const { body, neck, head, jaw, tongue, tail, legs, s } = F;
  const moving = gait !== 'stand';
  // the tail: low with its tip up as it walks, out behind at a run, swaying; flicked at its tip
  const sway = Math.sin(t * 1.3 + (a.seed ?? 0) * 7);
  tail[0].rotation.x = moving ? (gait === 'run' ? 1.4 : 0.9) : 0.35;
  for (let k = 1; k < tail.length; k++) tail[k].rotation.x = moving ? (gait === 'run' ? 0.05 : -0.18) : 0.22;
  tail[0].rotation.z = 0.15 * sway;
  if (a.flick || anim === 'crouch' || anim === 'stalk') for (let k = 3; k < tail.length; k++) tail[k].rotation.z = 0.35 * Math.sin(t * 7 + k * 0.9) * ((k - 2) / 3);
  if (a.species === 'cat' && moving && gait === 'walk') {
    // (a house cat walks with its tail up, the tip hooked)
    tail[0].rotation.x = 2.7;
    tail[4].rotation.x = tail[5].rotation.x = -0.35;
  }
  if (moving) {
    const amp = gait === 'walk' ? PT.catSwingWalk : gait === 'trot' ? PT.catSwingTrot : PT.catSwingRun;
    swingLegs(F, gait, amp, 1, PT.catFold);
    if (gait === 'run') {
      // the bound: the spine flexing and stretching, the body pitching
      const g = TAU * F.phase;
      body.rotation.x = 0.14 * Math.sin(g);
      body.position.y = F.rest.bodyY + 0.07 * s * Math.max(0, Math.sin(g + 1));
      body.scale.z = 1 + 0.06 * Math.sin(g);
      neck.rotation.x = -0.2 - 0.1 * Math.sin(g);
    } else {
      body.scale.z = 1;
      body.position.y = F.rest.bodyY + 0.01 * s * Math.sin(TAU * F.phase * 2);
      neck.rotation.x = gait === 'trot' ? -0.3 : -0.4;
    }
  } else body.scale.z = 1;
  switch (anim) {
    case 'stalk': {
      // low, slow, the head level with the back, the shoulders working
      body.position.y = F.rest.bodyY * 0.72;
      neck.rotation.x = 0.05;
      head.rotation.x = -0.05;
      for (const L of Object.values(legs)) {
        L.top.rotation.x += L.front ? -0.5 : 0.6;
        L.low.rotation.x += L.front ? 1.0 : -1.1;
      }
      tail[0].rotation.x = 0.8;
      break;
    }
    case 'crouch': {
      // flat to the ground, the rear wiggling, the eyes on it
      body.position.y = F.rest.bodyY * 0.48;
      body.rotation.z = a.flick ? 0.04 * Math.sin(t * 9) : 0;
      neck.rotation.x = 0.1;
      for (const L of Object.values(legs)) {
        L.top.rotation.x = L.front ? -0.9 : 1.1;
        L.low.rotation.x = L.front ? 1.8 : -2.0;
      }
      tail[0].rotation.x = 1.4;
      break;
    }
    case 'pounce':
    case 'jump': {
      // stretched out in the air: the fore paws reaching, the hind legs thrust back
      const f = a.leapF ?? 0.5;
      body.rotation.x = (anim === 'pounce' ? -0.35 : -0.25) + 0.6 * f;
      for (const L of [legs.LF, legs.RF]) (L.top.rotation.x = -1.1 + 0.4 * f), (L.low.rotation.x = -0.3);
      for (const L of [legs.LH, legs.RH]) (L.top.rotation.x = 0.9 - 0.6 * f), (L.low.rotation.x = 0.2);
      neck.rotation.x = -0.15;
      if (anim === 'pounce') {
        jaw.rotation.x = 0.5;
        tail[0].rotation.x = 1.5;
      }
      break;
    }
    case 'sit':
    case 'groom': {
      body.rotation.x = -0.65;
      body.position.y = F.rest.bodyY * 0.68;
      legs.LH.top.rotation.x = legs.RH.top.rotation.x = 1.65;
      legs.LH.low.rotation.x = legs.RH.low.rotation.x = -2.5;
      legs.LF.top.rotation.x = legs.RF.top.rotation.x = 0.62;
      neck.rotation.x = -0.75;
      head.rotation.x = 0.55;
      // (the tail curled round the feet)
      tail[0].rotation.set(0.2, 0, 0.5);
      for (let k = 1; k < tail.length; k++) tail[k].rotation.z = 0.3;
      if (anim === 'groom') {
        // a paw licked and drawn over the face, the head tilted to it
        const g = Math.sin(t * 4.5);
        legs.RF.top.rotation.x = -0.5 + 0.25 * g;
        legs.RF.low.rotation.x = 1.9;
        legs.RF.top.rotation.z = 0.25;
        head.rotation.set(0.75 + 0.15 * g, 0.15, -0.35);
        jaw.rotation.x = 0.12 + 0.08 * Math.max(0, Math.sin(t * 9));
        if (tongue) tongue.visible = Math.sin(t * 9) > 0.3;
      }
      break;
    }
    case 'lie': {
      body.position.y = F.rest.bodyY * 0.33;
      for (const L of [legs.LF, legs.RF]) (L.top.rotation.x = -1.35), (L.low.rotation.x = -0.15);
      for (const L of [legs.LH, legs.RH]) (L.top.rotation.x = 1.3), (L.low.rotation.x = -2.3);
      neck.rotation.x = -0.25 + 0.05 * Math.sin(t * 0.4);
      tail[0].rotation.set(0.1, 0, 0.7);
      for (let k = 1; k < tail.length; k++) tail[k].rotation.z = 0.25;
      break;
    }
    case 'snarl': {
      // backing off from a fire, a torch, a shot (sim/animals.js scaredStep): low at the front, the
      // head up and drawn back, the jaw wide (the teeth bared), a fore paw up and swiping, the tail lashing
      body.position.y = F.rest.bodyY * 0.8;
      body.rotation.x = 0.1;
      neck.rotation.x = -0.15;
      head.rotation.x = -0.25;
      jaw.rotation.x = 0.55 + 0.1 * Math.sin(t * 6);
      if (tongue) tongue.visible = false;
      const sw = Math.max(0, Math.sin(t * 3.2));
      legs.RF.top.rotation.x = -0.4 - 0.9 * sw;
      legs.RF.low.rotation.x = 0.6 + 0.6 * sw;
      for (let k = 1; k < tail.length; k++) tail[k].rotation.z = 0.5 * Math.sin(t * 5 + k);
      break;
    }
    case 'bite': {
      // the head down and twisting, the jaw clamped, the fore paws holding
      neck.rotation.x = 0.2;
      head.rotation.set(0.2, 0.25 * Math.sin(t * 7), 0.15 * Math.sin(t * 7));
      jaw.rotation.x = 0.2;
      body.position.y = F.rest.bodyY * 0.8;
      body.rotation.x = 0.12;
      for (const L of [legs.LF, legs.RF]) (L.top.rotation.x = -0.8), (L.low.rotation.x = 0.4);
      for (const L of [legs.LH, legs.RH]) (L.top.rotation.x = 0.5), (L.low.rotation.x = -0.8);
      tail[0].rotation.x = 1.2;
      break;
    }
    default:
      if (!moving && a.flick) head.rotation.y = 0.2 * Math.sin(t * 0.8);
  }
}

function poseSquirrel(F, a, anim, gait, t) {
  const { body, neck, head, jaw, tail, legs, s } = F;
  const moving = gait !== 'stand';
  // the tail: up and curled over its back (each piece a little further over)
  tail[0].rotation.x = moving ? 1.7 : 2.3;
  for (let k = 1; k < tail.length; k++) tail[k].rotation.x = moving ? 0.12 : 0.42;
  if (a.flick) for (let k = 2; k < tail.length; k++) tail[k].rotation.x += 0.25 * Math.sin(t * 11 + k);
  if (moving) {
    swingLegs(F, gait === 'bound' ? 'bound' : 'walk', gait === 'bound' ? PT.squirrelSwingBound : PT.squirrelSwingWalk, PT.squirrelHindFold);
    if (gait === 'bound') {
      const g = TAU * F.phase;
      body.rotation.x = 0.3 * Math.sin(g);
      body.position.y = F.rest.bodyY + 0.03 * s * Math.max(0, Math.sin(g));
      for (let k = 1; k < tail.length; k++) tail[k].rotation.x = 0.1 + 0.15 * Math.sin(g + k * 0.5);
    }
  }
  switch (anim) {
    case 'sitUp': {
      // up on its haunches, the fore paws at its mouth, nibbling
      body.rotation.x = -1.15;
      body.position.y = F.rest.bodyY * 1.2;
      for (const L of [legs.LH, legs.RH]) (L.top.rotation.x = 0.4), (L.low.rotation.x = -0.4);
      for (const L of [legs.LF, legs.RF]) (L.top.rotation.x = -0.4), (L.low.rotation.x = -1.4);
      neck.rotation.x = -0.1;
      head.rotation.x = 0.85;
      jaw.rotation.x = 0.2 * Math.max(0, Math.sin(t * 18));
      tail[0].rotation.x = 1.0;
      for (let k = 1; k < tail.length; k++) tail[k].rotation.x = 0.35 + (a.flick ? 0.2 * Math.sin(t * 9 + k) : 0);
      break;
    }
    case 'graze': {
      neck.rotation.x = 0.6;
      head.rotation.x = 0.4 + 0.1 * Math.sin(t * 6);
      break;
    }
    case 'cling': {
      for (const L of Object.values(legs)) (L.top.rotation.x = L.front ? -0.6 : 0.4), (L.low.rotation.x = L.front ? 0.4 : -0.5);
      neck.rotation.x = -0.2 + 0.25 * Math.sin(t * 0.9);
      tail[0].rotation.x = 0.4;
      break;
    }
  }
}

function poseRabbit(F, a, anim, gait, t) {
  const { body, neck, head, jaw, tail, ears, legs, s } = F;
  const moving = gait !== 'stand';
  // the ears: up, a little back; laid back flat at a run and frozen
  for (const e of ears) e.rotation.x = -0.25;
  if (moving) {
    swingLegs(F, gait === 'run' ? 'bound' : 'hop', gait === 'run' ? PT.rabbitSwingRun : PT.rabbitSwingHop, PT.rabbitHindFold);
    const g = TAU * F.phase;
    body.rotation.x = 0.25 * Math.sin(g);
    body.position.y = F.rest.bodyY + (gait === 'run' ? 0.05 : 0.035) * s * Math.max(0, Math.sin(g));
    if (gait === 'run') for (const e of ears) e.rotation.x = -1.1;
  }
  switch (anim) {
    case 'sitUp': {
      // up on its haunches, the ears up and turning
      body.rotation.x = -0.85;
      body.position.y = F.rest.bodyY * 1.35;
      for (const L of [legs.LH, legs.RH]) (L.top.rotation.x = -0.2), (L.low.rotation.x = 0.6);
      for (const L of [legs.LF, legs.RF]) (L.top.rotation.x = 0.3), (L.low.rotation.x = -0.6);
      neck.rotation.x = -0.35;
      head.rotation.x = 0.7;
      ears.forEach((e, i) => (e.rotation.x = 0.1 + 0.15 * Math.sin(t * 1.7 + i * 2)));
      break;
    }
    case 'thump': {
      // a hind foot slammed down: the alarm
      const k = Math.max(0, Math.sin(t * 14));
      legs.LH.top.rotation.x = legs.RH.top.rotation.x = F.rest.hindTop + 0.5 * k;
      body.rotation.x = -0.15;
      for (const e of ears) e.rotation.x = 0.05;
      break;
    }
    case 'freeze': {
      // flat to the ground, the ears laid along its back, still
      body.position.y = F.rest.bodyY * 0.72;
      neck.rotation.x = -0.05;
      for (const e of ears) e.rotation.x = -1.35;
      break;
    }
    case 'graze': {
      neck.rotation.x = 0.55;
      head.rotation.x = 0.35;
      jaw.rotation.x = 0.15 * Math.max(0, Math.sin(t * 12));
      ears.forEach((e, i) => (e.rotation.x = -0.4 + 0.1 * Math.sin(t * 0.9 + i)));
      break;
    }
    case 'lie': {
      body.position.y = F.rest.bodyY * 0.65;
      for (const L of [legs.LF, legs.RF]) (L.top.rotation.x = -1.2), (L.low.rotation.x = 0);
      for (const e of ears) e.rotation.x = -0.9;
      break;
    }
  }
}

/* ─────────────────────────────── the mice ─────────────────────────────── */


function poseMouse(F, a, anim, gait, t) {
  const { body, neck, head, tail, legs, ears, s } = F;
  const moving = gait !== 'stand';
  // the tail: out behind, a little curved, lying on the ground at rest
  tail[0].rotation.x = 1.35;
  for (let k = 1; k < tail.length; k++) tail[k].rotation.set(0.04, 0, 0.12 * Math.sin(t * 2 + k * 0.7 + (a.seed ?? 0) * 5));
  if (moving) {
    swingLegs(F, gait === 'run' ? 'bound' : 'trot', gait === 'walk' ? PT.mouseSwingWalk : PT.mouseSwingRun);
    const g = TAU * F.phase;
    body.position.y = F.rest.bodyY + (gait === 'run' ? 0.006 : 0.002) * s * Math.max(0, Math.sin(g));
    if (gait === 'run') body.rotation.x = 0.15 * Math.sin(g);
    for (let k = 1; k < tail.length; k++) tail[k].rotation.z = 0.25 * Math.sin(t * 14 + k * 0.9);
  }
  // (the nose always going)
  head.rotation.x = 0.06 * Math.sin(t * 23);
  switch (anim) {
    case 'sniff': {
      // up a little on its hind legs, the head up, the nose twitching, turning
      body.rotation.x = -0.35;
      body.position.y = F.rest.bodyY * 1.2;
      neck.rotation.x = -0.35;
      head.rotation.set(0.1 * Math.sin(t * 25), 0.4 * Math.sin(t * 1.3 + (a.seed ?? 0) * 7), 0);
      break;
    }
    case 'freeze': {
      // flat and still, the ears forward
      body.position.y = F.rest.bodyY * 0.8;
      head.rotation.x = 0;
      for (const e of ears) e.rotation.x = 0.2;
      break;
    }
    case 'graze': {
      neck.rotation.x = 0.45;
      head.rotation.x = 0.25 + 0.08 * Math.sin(t * 15);
      break;
    }
    case 'groom': {
      // up on its haunches washing its face, the fore paws over the snout
      body.rotation.x = -1.05;
      body.position.y = F.rest.bodyY * 1.6;
      for (const L of [legs.LH, legs.RH]) (L.top.rotation.x = 0.9), (L.low.rotation.x = -0.8);
      const g = Math.sin(t * 12);
      for (const L of [legs.LF, legs.RF]) (L.top.rotation.x = -1.5 + 0.35 * g), (L.low.rotation.x = -1.2);
      neck.rotation.x = 0.4;
      head.rotation.x = 0.5 + 0.15 * g;
      break;
    }
  }
}

/* ─────────────────────────────── the snakes ─────────────────────────────── */

const SNAKE_RINGS = 40;
const SNAKE_SIDES = 10;

/** A snake's scales: rows of them round the body, the coat's pattern down its back, its belly. */
function snakeMaterial(coat, L, R) {
  const U = {
    uBase: { value: new THREE.Color(...coat.base) },
    uStripe: { value: new THREE.Color(...coat.stripe) },
    uBelly: { value: new THREE.Color(...coat.belly) },
    uMane: { value: new THREE.Color(...(coat.mane ?? coat.base)) },
    uPattern: { value: coat.pattern ?? 4 },
    uL: { value: L },
    uR: { value: R },
  };
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.05 });
  patchShader(m, 'animals:830', (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vSU;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSU = uv;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform vec3 uBase, uStripe, uBelly, uMane;
uniform float uPattern, uL, uR;
varying vec2 vSU;
float sh1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  // where on the body: s metres from the snout, a the way round from the spine (0 the back, ±π the belly), d that in metres
  float s = vSU.x * uL;
  float a = (vSU.y - 0.25) * 6.28318;
  a = a > 3.14159 ? a - 6.28318 : a;
  float d = a * uR;
  float belly = smoothstep(2.0, 2.5, abs(a));
  vec3 c = uBase;
  float st = 0.0;
  float head = 1.0 - smoothstep(0.035, 0.05, vSU.x);
  if (uPattern < 4.5) {
    // a viper: the dark zigzag down its back, a row of spots along each flank, a V on its head
    float per = uR * 2.6;
    float zz = abs(fract(s / per) * 2.0 - 1.0) * 2.0 - 1.0;
    st = smoothstep(uR * 0.38, uR * 0.26, abs(d - zz * uR * 0.42)) * (1.0 - head);
    float sp = fract(s / per + 0.5);
    st = max(st, smoothstep(0.3, 0.18, length(vec2((sp - 0.5) * per, abs(d) - uR * 1.45) / uR)) * (1.0 - head));
    st = max(st, head * smoothstep(uR * 0.3, uR * 0.15, abs(abs(d) - (vSU.x * uL - 0.004) * 0.9)) * step(abs(a), 1.2));
    st *= 1.0 - belly;
  } else {
    // a grass snake: olive, black bars down its flanks, the yellow collar and the black crescent behind it
    float per = uR * 3.2;
    float bar = smoothstep(0.42, 0.3, abs(fract(s / per) - 0.5)) * smoothstep(uR * 0.6, uR * 0.95, abs(d)) * (1.0 - belly);
    st = bar * step(0.075, vSU.x);
    float collar = smoothstep(0.045, 0.05, vSU.x) * (1.0 - smoothstep(0.06, 0.065, vSU.x)) * step(0.4, abs(a)) * (1.0 - belly);
    float crescent = smoothstep(0.064, 0.067, vSU.x) * (1.0 - smoothstep(0.074, 0.078, vSU.x)) * (1.0 - belly);
    st = max(st, crescent);
    c = mix(c, uMane, collar);
  }
  c = mix(c, uStripe, clamp(st, 0.0, 1.0));
  // the belly: broad plates across it (a grass snake's chequered)
  vec3 bc = uBelly;
  if (uPattern > 4.5) bc = mix(uBelly, uStripe, step(0.5, fract(s / (uR * 1.1) + step(0.0, a) * 0.5)) * 0.85);
  c = mix(c, bc, belly);
  // the scales: rows round the body, each row half a scale on from the last; a dark edge and a keel
  float n = 15.0;
  vec2 g = vec2(s / (uR * 0.5), vSU.y * n * 2.0);
  g.y += mod(floor(g.x), 2.0) * 0.5;
  vec2 f = fract(g) - 0.5;
  float edge = smoothstep(0.32, 0.5, max(abs(f.x) * 0.9 + f.y * f.y, abs(f.y)));
  if (belly > 0.5) edge = smoothstep(0.38, 0.5, abs(fract(s / (uR * 0.55)) - 0.5));
  float keel = (uPattern < 4.5 && belly < 0.5) ? smoothstep(0.06, 0.0, abs(f.y)) * 0.15 : 0.0;
  c *= (1.0 - 0.35 * edge) * (0.92 + 0.12 * sh1(floor(g))) + keel;
  diffuseColor.rgb = c;
}`);
  });
  m.customProgramCacheKey = () => 'animal-snake-v1';
  return m;
}

/** The 📦 library object whose figure.glb a snake's body is. */
export const snakeFigureId = (sp) => libraryId(sp.replace(/([A-Z])/g, '-$1').toLowerCase());

/**
 * A snake: a smooth tube of rings along its spine (its geometry rebuilt each frame from where its body lies:
 * poseSnake), its head flattened, the tail tapering to a point; eyes, a forked tongue. Its file's
 * (public/library/objects/<its id>/figure.glb: render/partFigures.js): its rings (their topology and their
 * place round it; where they lie written each frame), their spacing along it (closer near the head) and its radius
 * there (a rounded snout, the head: a viper's broad and flat, the neck, the body, the tail to a point), × its size;
 * its scales' pattern its coat's (the shader's). null while its figure is coming.
 */
function buildSnake(sp, coatName, size) {
  const fig = partFigure(snakeFigureId(sp));
  if (!fig) return null;
  const S = SPECIES[sp];
  const coat = COATS[coatName] ?? COATS[S.coats[0]];
  const key = fig.data.variants[coatName] ? coatName : '*';
  const L = S.length * size, R = S.radius * size;
  const { root, refs } = buildParts(fig, key, size, { material: (d) => (d.kind === 'snake' ? snakeMaterial(coat, L, R) : plainOf(d)) });
  const F = { ...refs, kind: 'snake', species: sp, root, trail: null, coilK: 0, riseK: 0, amp: 0, world: true };
  skinSnake(F);
  return F;
}

/**
 * A snake's skeleton (FEAT-208, PLAN3 HM): a bone at each ring of its body, posed along its track each frame
 * (poseSnake); its body a skin on them, each ring's outline in its bone's frame (once: its radius and its flattened
 * belly and head), so the rings are no longer written each frame. A chain from the neck's end of its body (its root)
 * to the snout and to the tail's tip, each bone a turn and a move from the one before: a clip by keys plays over the
 * track's wave (layered or added: rig/beastClips.js playClip; the Rig's 🦴 Keys: F.b, its IK chains F.chains).
 */
function skinSnake(F) {
  const old = F.mesh, n = F.ringS.length, RS = SNAKE_SIDES;
  const g = old.geometry.clone();
  const P = g.attributes.position.array, N = g.attributes.normal.array;
  const sI = new Uint16Array(P.length / 3 * 4), sW = new Float32Array(P.length / 3 * 4);
  for (let i = 0; i < n; i++) {
    const r = F.radius[i], hy = i < n * 0.12 ? 0.7 : 0.88;
    for (let j = 0; j <= RS; j++) {
      const th = (j / RS) * TAU, cs = Math.cos(th), sn = Math.sin(th);
      const vy = sn < 0 ? sn * 0.62 : sn * hy;
      const v = i * (RS + 1) + j, k3 = v * 3;
      P[k3] = r * cs, P[k3 + 1] = r * vy, P[k3 + 2] = 0;
      const nl = Math.hypot(cs, sn) || 1;
      N[k3] = cs / nl, N[k3 + 1] = sn / nl, N[k3 + 2] = 0;
      sI[v * 4] = i;
      sW[v * 4] = 1;
    }
  }
  for (const a of ['position', 'normal']) g.attributes[a].setUsage(THREE.StaticDrawUsage);
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(sI, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sW, 4));
  const hub = Math.round(n * 0.3);
  F.bones = new Array(n);
  F.bones[hub] = rigBone('spine' + hub, F.root, true);
  for (let i = hub - 1; i >= 0; i--) F.bones[i] = rigBone('spine' + i, F.bones[i + 1], true);
  for (let i = hub + 1; i < n; i++) F.bones[i] = rigBone('spine' + i, F.bones[i - 1], true);
  F.boneOrder = [hub];
  for (let i = hub - 1; i >= 0; i--) F.boneOrder.push(i);
  for (let i = hub + 1; i < n; i++) F.boneOrder.push(i);
  F.boneOrder = F.boneOrder.map((i) => F.bones[i]);
  F.b = Object.fromEntries(F.bones.map((b) => [b.name, b]));
  F.chains = [
    { id: 'neck', label: 'Neck to the snout', chain: F.bones.slice(1, hub).reverse(), end: F.bones[0] },
    { id: 'tail', label: 'Tail', chain: F.bones.slice(hub + 1, n - 1), end: F.bones[n - 1] },
  ];
  const m = new THREE.SkinnedMesh(g, old.material);
  m.name = old.name;
  m.castShadow = old.castShadow;
  m.receiveShadow = old.receiveShadow;
  m.bind(new THREE.Skeleton(F.bones, F.bones.map(() => new THREE.Matrix4())), new THREE.Matrix4());
  old.parent.add(m);
  old.removeFromParent();
  F.mesh = m;
  cullSkinned(m, { pad: 0.02 }); // (the sphere round its bones: render/culling.js)
}

const _v = new THREE.Vector3();
/** A point at arc length s back along the snake's track (its head's path): [x, y, z] and the way forward there. */
function alongTrail(tr, s) {
  let acc = 0;
  for (let i = 0; i + 1 < tr.length; i++) {
    const a = tr[i], b = tr[i + 1];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    if (acc + d >= s && d > 1e-6) {
      const f = (s - acc) / d;
      return [[a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f], [(a[0] - b[0]) / d, (a[2] - b[2]) / d]];
    }
    acc += d;
  }
  // (past the end of it: straight on back)
  const n = tr.length;
  const a = tr[n - 1], b = tr[Math.max(0, n - 2)];
  const d = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
  const fw = n > 1 ? [(b[0] - a[0]) / d, (b[2] - a[2]) / d] : [0, 1];
  return [[a[0] - fw[0] * (s - acc), a[1], a[2] - fw[1] * (s - acc)], fw];
}

/**
 * Where a snake's body lies, each frame: along its track behind its head with the travelling wave
 * on it (sim/animals.js slither: the wave's phase the distance it has gone, so the body runs along
 * its own sinuous track), or basking in loose curves; coiled (a flat spiral, the head resting on
 * it); risen (the front of it up in an S, ready); striking (the S thrown straight out at him).
 */
function poseSnake(F, a, t, dt) {
  const S = SPECIES[a.species];
  const { L, R, ringS, radius } = F;
  const n = ringS.length;
  const y0 = a.p[1];
  const fw = [Math.sin(a.yaw ?? 0), Math.cos(a.yaw ?? 0)];
  const side = [fw[1], -fw[0]];
  // its track: where its head has been
  if (!F.trail) F.trail = [a.p.slice(), [a.p[0] - fw[0] * L * 1.3, y0, a.p[2] - fw[1] * L * 1.3]];
  const tr = F.trail;
  const d0 = Math.hypot(a.p[0] - tr[0][0], a.p[2] - tr[0][2]);
  if (d0 > 0.012) tr.unshift(a.p.slice());
  else tr[0] = a.p.slice();
  let acc = 0;
  for (let i = 0; i + 1 < tr.length; i++) {
    acc += Math.hypot(tr[i + 1][0] - tr[i][0], tr[i + 1][2] - tr[i][2]);
    if (acc > L * 1.4) {
      tr.length = i + 2;
      break;
    }
  }
  const anim = a.anim ?? 'stand';
  const coiled = anim === 'coil' || anim === 'rise' || anim === 'strike';
  const k = Math.min(1, dt * 1.2);
  F.coilK += ((coiled ? 1 : 0) - F.coilK) * k;
  F.riseK += ((anim === 'rise' || anim === 'strike' ? 1 : anim === 'alert' ? 0.35 : 0) - F.riseK) * Math.min(1, dt * 4);
  const W = slither(a.species, a.speed ?? 0);
  const baskAmp = anim === 'bask' ? L * 0.07 : L * 0.03;
  const wantAmp = (a.speed ?? 0) > 0.02 ? W.amp : baskAmp;
  F.amp += (wantAmp - F.amp) * Math.min(1, dt * 2);
  const lam = (a.speed ?? 0) > 0.02 ? W.wavelength : L * 0.5;
  F.wave = a.wave ?? 0;
  // the coil: a flat spiral in from the tail, the neck on it, the head forward over it (risen: up in an S)
  const s0 = L * (F.riseK > 0.5 ? 0.32 : 0.22);
  const rIn = R * 2.4, gap = R * 2.15;
  const turns = (L - s0) / (TAU * (rIn + gap * 1.2));
  const rOut = rIn + gap * turns;
  const o = [a.p[0] - fw[0] * (rIn + s0 * 0.35), a.p[2] - fw[1] * (rIn + s0 * 0.35)];
  const reach = (a.strikeF ?? 0) * Math.min(S?.reach ?? 0.4, L * 0.55);
  const H = L * 0.2 * F.riseK * (1 - 0.55 * (a.strikeF ?? 0));
  const C = F.C ?? (F.C = Array.from({ length: n }, () => [0, 0, 0]));
  let phi = 0;
  for (let i = 0; i < n; i++) {
    const s = ringS[i];
    // along the track, the wave on it (small at the head)
    const [q, tf] = alongTrail(tr, s);
    const env = 0.35 + 0.65 * Math.min(1, s / (L * 0.25));
    const off = F.amp * env * Math.sin((TAU * (s - F.wave)) / lam);
    const px = q[0] + tf[1] * off, pz = q[2] - tf[0] * off;
    let cx, cy, cz;
    if (s >= s0) {
      // the spiral (the tail outermost, on the ground; the inner turns a little up on the outer)
      const f = (s - s0) / (L - s0);
      const rr = rIn + (rOut - rIn) * f;
      if (i > 0 && ringS[i - 1] >= s0) phi += (s - ringS[i - 1]) / rr;
      cx = o[0] + rr * (Math.cos(phi) * fw[0] + Math.sin(phi) * side[0]);
      cz = o[1] + rr * (Math.cos(phi) * fw[1] + Math.sin(phi) * side[1]);
      cy = y0 + R * 0.85 + R * 0.7 * (1 - f);
    } else {
      // the neck and the head: on from the spiral's start, forward; risen in an S, struck out straight
      const tau = (s0 - s) / s0;
      const fwd = s0 * (0.3 * tau - 0.12 * Math.sin(Math.PI * tau) * F.riseK) + reach * tau ** 2;
      const lat = s0 * 0.18 * Math.sin(Math.PI * tau * 2) * (1 - F.riseK);
      const bx = o[0] + rIn * fw[0], bz = o[1] + rIn * fw[1];
      cx = bx + fw[0] * fwd + side[0] * lat;
      cz = bz + fw[1] * fwd + side[1] * lat;
      cy = y0 + R * 1.6 + H * Math.sin((Math.PI / 2) * tau) ;
    }
    const kk = F.coilK;
    C[i][0] = px + (cx - px) * kk;
    C[i][2] = pz + (cz - pz) * kk;
    // (not coiled: on the ground, its head lifted a little when it is alert)
    const lift = s < L * 0.12 ? H * (1 - s / (L * 0.12)) : 0;
    C[i][1] = (q[1] + R * 0.8 + lift) * (1 - kk) + cy * kk;
  }
  // the spine's bones (FEAT-208, PLAN3 HM): one at each ring, x its side, y its up, z along it to the tail; the
  // rings round them are its skin, carried on the GPU (buildSnake)
  let hx = 0, hz = 1;
  for (let i = 0; i < n; i++) {
    const a0 = C[Math.max(0, i - 1)], a1 = C[Math.min(n - 1, i + 1)];
    let tx = a0[0] - a1[0], ty = a0[1] - a1[1], tz = a0[2] - a1[2];
    const tl = Math.hypot(tx, ty, tz) || 1;
    tx /= tl, ty /= tl, tz /= tl;
    if (i === 0) (hx = tx), (hz = tz);
    // side = t × up, up' = side × t
    let sx = -tz, sz = tx;
    const sl = Math.hypot(sx, sz) || 1;
    sx /= sl, sz /= sl;
    const ux = -sz * ty, uy = sz * tx - sx * tz, uz = sx * ty;
    const e = F.bones[i].userData.R.elements;
    e[0] = sx, e[1] = 0, e[2] = sz, e[3] = 0;
    e[4] = ux, e[5] = uy, e[6] = uz, e[7] = 0;
    e[8] = -tx, e[9] = -ty, e[10] = -tz, e[11] = 0; // (z to the tail: a right-handed frame, so it is a turn)
    e[12] = C[i][0], e[13] = C[i][1], e[14] = C[i][2], e[15] = 1;
  }
  bonesLocal(F.boneOrder);
  bonesWorld(F.boneOrder, F.root);
  // the eyes on its head, the tongue out of its snout, flicking
  const hd = C[Math.round(n * 0.03)];
  const hl = Math.hypot(hx, hz) || 1;
  const fx = hx / hl, fz = hz / hl;
  F.eyes.forEach((e, j) => {
    const sgn = j ? 1 : -1;
    e.position.set(hd[0] + fz * R * 0.75 * sgn + fx * R * 0.2, hd[1] + R * 0.35, hd[2] - fx * R * 0.75 * sgn + fz * R * 0.2);
  });
  // (its flick: the snake's tongue set's, FEAT-233 T9, people/body/tongueSet.js: out and in over its time, a pause, again while it
  // tastes the air; the forked tip's flicker wagging it)
  const tip = C[0];
  const fl = creatureTongueAt('snake', 'flick', t % (motionLength(tongueSet(CREATURE_TONGUES.snake), 'flick') || 0.21), _tmo);
  F.tongue.visible = !!a.tongue && fl.out > 0.05;
  F.tongue.position.set(tip[0], tip[1] - R * 0.1, tip[2]);
  F.tongue.rotation.set(0.3 * (fl.flicker - 0.3), Math.atan2(fx, fz), 0, 'YXZ');
  F.tongue.scale.setScalar(0.4 + 0.6 * fl.out);
}

/* ─────────────────────────────── the birds ─────────────────────────────── */

/**
 * Feathers (MeshStandardMaterial, the pattern in the fragment shader): part 0 the body, 1 the arm
 * of the wing, 2 the hand, 3 the tail, 4 the head. A wing's or the tail's uv: across the span (or
 * the fan) and along its chord from the leading edge to the trailing: the coverts in rows of small
 * rounded feathers, the flight feathers long with a dark shaft, their tips rounded off one by one
 * (the hand's outer ones notched apart: a buzzard's, a crow's fingers); the body in small scallops,
 * paler underneath. The plumage: a crow's black with a blue gloss; a gull's grey back and white,
 * its black wing tips with white spots; a pigeon's blue-grey with two black bars across the wing
 * and the green sheen on its neck; a buzzard's brown, its pale underwing with the dark wrist patch
 * and the barred flight feathers. Seen from below (gl_FrontFacing) a wing shows its underside.
 */
function featherMaterial(pl, part, { L = 0.4, span0 = 0, spanK = 1, fold = 0 } = {}, merged = false) {
  // merged (mergeCreature): one material for all of a bird's feathers, each part's own values
  // (the part, where its span starts and how much of it it is, whether it folds) from its
  // vertices (aFeat); seen from both sides, as the wings and the tail were
  const PER_PART = 'uniform float uPart, uSpan0, uSpanK;';
  const U = {
    uBase: { value: new THREE.Color(...pl.base) },
    uStripe: { value: new THREE.Color(...pl.stripe) },
    uBelly: { value: new THREE.Color(...pl.belly) },
    uMane: { value: new THREE.Color(...(pl.mane ?? pl.belly)) },
    uPattern: { value: pl.pattern ?? 10 },
    uPart: { value: part },
    uL: { value: L },
    uSpan0: { value: span0 },
    uSpanK: { value: spanK },
    uFold: { value: fold },
    // (its state, render/feathers.js: x its flight feathers and tail drawn as cards, y wet, z fluffed, w ruffled)
    uFx: { value: new THREE.Vector4() },
    // (the head's crown and throat as its feather cards wear them, render/feathers.js plumageOf: under the cards close up)
    uHeadC: { value: new THREE.Color(...(pl.feathers?.head ?? pl.base)) },
    uHeadT: { value: new THREE.Color(...(pl.feathers?.throat ?? pl.belly)) },
  };
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: pl.pattern === 10 || pl.pattern === 14 ? 0.5 : 0.85, side: merged || (part >= 1 && part <= 3) ? THREE.DoubleSide : THREE.FrontSide });
  m.userData.U = U;
  m.userData.feather = { pl, part, L, span0, spanK };
  patchShader(m, 'animals:1139', (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFU;\nvarying vec3 vFP;\nvarying vec3 vFN;' + (merged ? '\nattribute vec4 aFeat;\nvarying vec4 vFeat;' : ''))
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFU = uv;\nvFP = position;\nvFN = normal;' + (merged ? '\nvFeat = aFeat;' : ''));
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform vec3 uBase, uStripe, uBelly, uMane;
uniform float uPattern, uL, uFold;
uniform vec4 uFx;
uniform vec3 uHeadC, uHeadT;
${merged ? 'varying vec4 vFeat;' : PER_PART}
varying vec2 vFU;
varying vec3 vFP;
varying vec3 vFN;
float fh2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  ${merged ? 'float uPart = floor(vFeat.x + 0.5), uSpan0 = vFeat.y, uSpanK = vFeat.z;' : ''}
  vec3 c = uBase;
  bool top = gl_FrontFacing || uFold${merged ? ' * vFeat.w' : ''} > 0.5;
  float shade = 1.0;
  if (uPart > 0.5 && uPart < 2.5) {
    // a wing: u the span from the shoulder (the arm to 0.42, the hand beyond), v from the leading edge back
    float u = uSpan0 + vFU.x * uSpanK;
    float v = vFU.y;
    float nF = uPart < 1.5 ? 11.0 : 10.0;
    float f = fract(vFU.x * nF);
    float covert = uPart < 1.5 ? 0.42 : 0.36;
    // the flight feathers' tips, rounded; the hand's outer ones notched apart (its fingers)
    float notch = (uPart > 1.5 && u > 0.78 && uPattern != 12.0) ? 0.3 : 0.045;
    // (a penguin's flipper, WP-SEABIRDS: flat and stiff, no flight feathers, so no tips cut and no cards for them)
    bool flipper = uPattern > 13.5 && uPattern < 14.5;
    if (!flipper && v > covert && v > 1.0 - notch * (2.0 * f - 1.0) * (2.0 * f - 1.0)) discard;
    // (its flight feathers drawn as cards close up: render/feathers.js)
    if (!flipper && uFx.x > 0.5 && v > covert + 0.04) discard;
    if (flipper) {
      // (its scale-like small feathers, all over it)
      shade = 0.9 + 0.1 * fh2(floor(vec2(vFU.x * 46.0, v * 16.0)));
    } else if (v < covert) {
      // the coverts: rows of small feathers, each row half a feather on
      float rv = v / covert * 3.0;
      float row = floor(rv);
      float g = fract(vFU.x * nF * 2.2 + row * 0.5);
      shade = 0.86 + 0.14 * smoothstep(0.0, 0.25, fract(rv)) * (1.0 - 0.6 * abs(2.0 * g - 1.0));
    } else {
      shade = 0.8 + 0.2 * smoothstep(0.0, 0.12, f) * smoothstep(1.0, 0.88, f);
      shade *= 1.0 - 0.3 * smoothstep(0.04, 0.0, abs(f - 0.5));
    }
    if (uPattern < 10.5) {
      c = top ? mix(uBase, uMane, 0.25 * (1.0 - v)) : uBelly;
    } else if (uPattern < 11.5) {
      // a gull: grey above, white below and along the trailing edge; the hand's tip black, white spots in it
      c = top ? uBase : uBelly;
      if (uPart < 1.5 && v > 0.86) c = uBelly;
      if (u > 0.8) {
        float tipK = smoothstep(0.8, 0.86, u);
        c = mix(c, uStripe, tipK * (top ? 1.0 : 0.85));
        if (u > 0.9 && v > 0.62 && v < 0.82 && f > 0.25 && f < 0.75) c = uBelly;
      }
    } else if (uPattern < 12.5) {
      // a pigeon: blue-grey; two black bars across the arm; the hand darker, its tips black
      c = top ? uBase : uBelly * 1.15;
      if (top && uPart < 1.5 && ((v > 0.5 && v < 0.58) || (v > 0.68 && v < 0.77))) c = uStripe;
      if (uPart > 1.5) c = mix(c * 0.78, uStripe, smoothstep(0.75, 0.92, v) * (top ? 0.9 : 0.5));
    } else if (uPattern < 13.5) {
      // a buzzard: brown above, its feathers edged paler; below pale, the dark wrist, the barred flight feathers, the dark trailing edge
      // (each feather a little its own shade: by its row and place in it, as the scallops are, not a grid of cells)
      if (top) {
        float rowI = v < covert ? floor(v / covert * 3.0) : 9.0;
        float colI = v < covert ? floor(vFU.x * nF * 2.2 + rowI * 0.5) : floor(vFU.x * nF);
        c = uBase * (0.94 + 0.12 * (1.0 - 0.7 * uFx.x) * fh2(vec2(colI, rowI)));
      }
      else {
        c = uMane;
        float wrist = smoothstep(0.1, 0.03, length(vec2(u - 0.43, (v - 0.22) * 0.6)));
        c = mix(c, uStripe, wrist);
        if (v > covert) c = mix(c, uStripe, 0.45 * step(0.5, fract(v * 13.0)) + 0.6 * smoothstep(0.86, 0.94, v));
        if (u > 0.85) c = mix(c, uStripe, 0.7);
        else c = mix(c, uBase, smoothstep(0.4, 0.1, v) * 0.5 * step(0.5, fh2(floor(vec2(vFU.x * 30.0, v * 12.0)))));
      }
    } else if (flipper) {
      // a penguin's flipper (WP-SEABIRDS): black outside, a thin white trailing edge; white inside, its tip and leading edge dark
      c = top ? mix(uBase, uBelly, 0.85 * smoothstep(0.84, 0.92, v)) : mix(uBelly, uBase, max(smoothstep(0.82, 0.95, u), 0.8 * smoothstep(0.14, 0.02, v)));
    } else {
      // a goose's wing (WP-SEABIRDS): the forewing's coverts white, the flight feathers dark (the arm's a dark speculum), white beneath with dark tips
      if (top) c = v < covert ? uBelly : uStripe * (uPart < 1.5 ? 1.3 : 1.0);
      else c = v < covert ? uBelly : mix(uBelly, uStripe, 0.35 + 0.5 * smoothstep(0.7, 0.95, u));
    }
  } else if (uPart > 2.5 && uPart < 3.5) {
    // the tail: a fan of feathers, their tips rounded
    float f = fract(vFU.x * 12.0);
    if (uFx.x > 0.5) discard;
    if (vFU.y > 1.0 - 0.06 * (2.0 * f - 1.0) * (2.0 * f - 1.0)) discard;
    shade = 0.82 + 0.18 * smoothstep(0.0, 0.15, f) * smoothstep(1.0, 0.85, f);
    if (uPattern < 10.5) c = uBase;
    else if (uPattern < 11.5) c = uBelly;
    else if (uPattern < 12.5) c = mix(uBase * 0.9, uStripe, smoothstep(0.78, 0.84, vFU.y));
    else if (uPattern < 13.5) c = mix(top ? uBase * 1.15 : uMane, uStripe, step(0.62, fract(vFU.y * 9.0)) * 0.6);
    else if (uPattern < 14.5) c = uBase;
    else c = uStripe;
  } else {
    // the body and the head: small scallops, paler underneath
    vec3 P = vFP / uL;
    vec3 N = normalize(vFN);
    vec2 g = vec2(P.z * 36.0, atan(P.y, P.x) * 5.0);
    g.y += mod(floor(g.x), 2.0) * 0.5;
    vec2 q = fract(g) - 0.5;
    shade = 0.88 + 0.12 * smoothstep(0.5, 0.2, length(q));
    float under = smoothstep(-0.15, -0.6, N.y);
    if (uPattern < 10.5) c = mix(uBase, uMane, 0.3 * smoothstep(0.3, 0.9, N.y));
    else if (uPattern < 11.5) c = uPart > 3.5 ? uBelly : mix(uBelly, uBase, smoothstep(0.35, 0.75, N.y) * step(-0.05, -P.z));
    else if (uPattern < 12.5) {
      c = uPart > 3.5 ? uBase * 0.82 : mix(uBase, uBelly, under);
      // the sheen on the neck: green, purple by how it is seen
      float neck = uPart > 3.5 ? smoothstep(0.0, -0.06, P.y) : smoothstep(0.12, 0.2, P.z);
      c = mix(c, mix(uMane, vec3(0.45, 0.25, 0.5), 0.5 + 0.5 * sin(P.x * 40.0 + P.y * 30.0)), neck * 0.75);
    } else if (uPattern < 13.5) {
      c = mix(uBase, uBelly, under);
      if (under > 0.3) c = mix(c, uStripe, 0.5 * step(0.6, fract(P.x * 50.0 + fh2(floor(P.zz * 30.0)) )) * smoothstep(0.0, 0.2, P.z + 0.1));
      c = mix(c, uMane, smoothstep(0.03, 0.0, abs(P.z - 0.1)) * under);
    } else if (uPattern < 14.5) {
      // a penguin (WP-SEABIRDS): its head and neck black (the white band over its crown the figure's own), its back black,
      // its front white, the line between them sharp along the flank; the throat's black over the top of the chest; sleek
      shade = mix(1.0, shade, 0.4);
      c = uPart > 3.5 ? uBase : mix(uBase, uBelly, smoothstep(0.06, -0.1, N.y) * smoothstep(0.22, 0.16, P.z));
    } else {
      // a goose (WP-SEABIRDS): its head and neck its coat's mane (a gander's white, a goose's rufous) down over the breast's
      // front, its back the base, below paler, the breast and flanks finely barred dark
      if (uPart > 3.5) c = uMane;
      else {
        c = mix(uBase, uBelly, smoothstep(-0.1, -0.5, N.y));
        float bar = step(0.62, fract(P.z * 55.0 + 0.3 * sin(P.x * 40.0)));
        c = mix(c, uStripe, 0.5 * bar * smoothstep(0.5, -0.2, N.y));
        c = mix(c, uMane, 0.8 * smoothstep(0.17, 0.24, P.z));
      }
    }
    // (its head under the feather cards close up: their colours, so no gap between them shows another)
    if (uPart > 3.5 && uFx.x > 0.5) c = mix(uHeadT, uHeadC, smoothstep(-0.35, 0.35, N.y - 0.5 * N.z));
  }
  // its state (render/feathers.js): ruffled, the feathers lifted here and there; fluffed, softer; wet, the barbs
  // clumped into dark strands
  shade *= 1.0 - 0.16 * uFx.w * fh2(floor(vFP.xz / uL * 45.0 + vFP.y / uL * 20.0));
  shade = mix(shade, 1.0, 0.5 * uFx.z);
  shade *= 1.0 - 0.3 * uFx.y * step(0.55, fract(vFU.x * 31.0 + vFP.y / uL * 17.0 + fh2(floor(vFP.xz / uL * 22.0))));
  diffuseColor.rgb = c * shade * (1.0 - 0.38 * uFx.y);
}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, 0.3, uFx.y);`);
  });
  m.customProgramCacheKey = () => (merged ? 'animal-feather-merged-v2' : 'animal-feather-v2');
  return m;
}

/** A wing's panel (its arm or its hand): span x along it (mirrored for the right wing), chord z from the leading edge back; uv across it. */
function wingPanel(len, lead, trail, sgn, nu = 6, nv = 4, camber = 0) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= nu; i++)
    for (let j = 0; j <= nv; j++) {
      const u = i / nu, v = j / nv;
      const zl = lead(u), zt = trail(u);
      pos.push(sgn * u * len, camber * Math.sin(Math.PI * v) * (1 - 0.6 * u), zl + (zt - zl) * v);
      uv.push(u, v);
    }
  for (let i = 0; i < nu; i++)
    for (let j = 0; j < nv; j++) {
      const a = i * (nv + 1) + j, b = a + nv + 1;
      // (wound so that the top faces up on either wing)
      if (sgn > 0) idx.push(a, b, a + 1, b, b + 1, a + 1);
      else idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// the birds' builds (× its length; fold: how the wing lies folded, its shoulder's turn): the wing's shape (arm chord, hand chord, the hand's taper: a
// gull's long and pointed, a buzzard's broad and fingered), the tail, the beak, the legs, the head
const BUILDS = {
  crow: { arm: 0.42, hand: 0.4, tipK: 0.55, tail: 0.36, tailW: 0.16, beak: 0.11, beakR: 0.026, hook: 0, legs: 0.17, head: 0.064, stand: -0.3, fold: [-0.6, 1.2, 0.4] },
  gull: { arm: 0.34, hand: 0.3, tipK: 0.9, tail: 0.26, tailW: 0.18, beak: 0.1, beakR: 0.02, hook: 0.25, legs: 0.14, head: 0.056, stand: -0.15, fold: [-0.8, 1.25, 0.3] },
  pigeon: { arm: 0.4, hand: 0.36, tipK: 0.8, tail: 0.36, tailW: 0.17, beak: 0.045, beakR: 0.014, hook: 0, legs: 0.11, head: 0.062, stand: -0.3, fold: [-0.4, 1.3, 0.3] },
  eagle: { arm: 0.5, hand: 0.5, tipK: 0.38, tail: 0.36, tailW: 0.22, beak: 0.075, beakR: 0.028, hook: 0.8, legs: 0.17, head: 0.072, stand: -0.45, fold: [-0.1, 1.35, 0.3] },
  buzzard: { arm: 0.46, hand: 0.44, tipK: 0.45, tail: 0.38, tailW: 0.2, beak: 0.06, beakR: 0.022, hook: 0.7, legs: 0.15, head: 0.068, stand: -0.5, fold: [-0.1, 1.35, 0.3] },
  // (sim/animalLife.js's night birds and the swallow: an owl's big round head and short tail, upright;
  // a bat's broad wings and no tail to speak of; a swallow's long pointed wings and forked tail)
  owl: { arm: 0.44, hand: 0.4, tipK: 0.5, tail: 0.24, tailW: 0.2, beak: 0.04, beakR: 0.02, hook: 0.9, legs: 0.15, head: 0.1, stand: -0.75, fold: [-0.2, 1.3, 0.3] },
  bat: { arm: 0.9, hand: 0.95, tipK: 0.3, tail: 0.12, tailW: 0.2, beak: 0.02, beakR: 0.02, hook: 0, legs: 0.06, head: 0.09, stand: -0.2, fold: [-0.9, 1.4, 0.5] },
  swallow: { arm: 0.42, hand: 0.5, tipK: 0.95, tail: 0.5, tailW: 0.14, beak: 0.03, beakR: 0.01, hook: 0, legs: 0.07, head: 0.06, stand: -0.2, fold: [-0.5, 1.3, 0.3], fork: 0.9 },
  // (poultry, PLAN3 FK: short round wings, the tail held up, a comb and wattles; a cock's sickles: fork)
  chicken: { arm: 0.36, hand: 0.3, tipK: 0.35, tail: 0.3, tailW: 0.16, beak: 0.05, beakR: 0.02, hook: 0.2, legs: 0.2, head: 0.07, stand: -0.15, fold: [-0.3, 1.3, 0.3], tailUp: 0.9, comb: true },
};

/** The 📦 library object whose figure.glb a bird's body is (render/partFigures.js; FEAT-200, PLAN3 GY): another species' figure
 * (birds.json figure: the magpie's the crow's), else its own entry (birds.json entry: the penguin's and the goose's, WP-SEABIRDS), else by its name. */
export const birdFigureId = (sp) => (SPECIES[sp]?.figure ? birdFigureId(SPECIES[sp].figure) : libraryId(SPECIES[sp]?.entry ?? sp));

/** The species whose figure a bird's body is (its own; a magpie the crow's, a mallard the gull's: WP-BIRDS3, birds.json figure). */
const figureSpecies = (sp) => (SPECIES[sp]?.figure && SPECIES[SPECIES[sp].figure] ? SPECIES[sp].figure : sp);
const _hc = new THREE.Color();
/** A linear colour as the figure keeps it (sRGB hex). */
const hexOfLinear = (c) => '#' + _hc.setRGB(c[0], c[1], c[2], THREE.LinearSRGBColorSpace).getHexString();
const nearHex = (a, b) => {
  const x = parseInt(String(a).slice(1), 16), y = parseInt(String(b).slice(1), 16);
  return [16, 8, 0].every((s) => Math.abs(((x >> s) & 255) - ((y >> s) & 255)) <= 2);
};
/**
 * A bird drawn on another's figure: its plain parts (the beak, the legs, the eyes) in its own coat's colours, where the
 * figure has its own species' first coat's (and what its species' recolour names: the gull's red bill spot the
 * mallard's bill). → (desc) → desc.
 */
function figureRecolour(sp, figSp, coatName) {
  const from = COATS[SPECIES[figSp].coats[0]], to = COATS[coatName];
  const map = [];
  for (const k of ['beak', 'legs', 'eye']) if (from?.[k] && to?.[k]) map.push([hexOfLinear(from[k]), hexOfLinear(to[k])]);
  for (const [hex, k] of Object.entries(SPECIES[sp].recolour ?? {})) if (to?.[k]) map.push([hex, hexOfLinear(to[k])]);
  const swap = (c) => map.find(([f]) => nearHex(f, c))?.[1] ?? c;
  return (d) => (d.kind === 'plain' && d.color ? { ...d, color: swap(d.color), ...(d.emissive ? { emissive: swap(d.emissive) } : {}) } : d);
}

/**
 * A bird (in metres): its body an egg of feathers, the head with its beak and eyes, the tail a fan, the wings each an
 * arm and a hand (two panels in a chain from the shoulder: they beat, glide, fold along its back), two legs with their
 * toes. Its body its file's (public/library/objects/<its id>/figure.glb: render/partFigures.js), a variant a
 * coat and sex (a cock's comb, a swallow's streamers), each part once at size 1, drawn × its size; its plumage (by its
 * sex and the season: render/feathers.js plumageOf) its look, the feathers' shader's. null while its figure is coming.
 */
function buildBird(sp, coatName, size, a = null) {
  const fig = partFigure(birdFigureId(sp));
  if (!fig) return null;
  const S = SPECIES[sp];
  coatName = COATS[coatName] ? coatName : S.coats[0];
  // (on another's figure, WP-BIRDS3: scaled to its own length, its plain parts in its own colours)
  const figSp = figureSpecies(sp);
  const recolour = figSp !== sp ? figureRecolour(sp, figSp, coatName) : null;
  if (figSp !== sp) size *= S.length / SPECIES[figSp].length;
  // (its plumage by its sex and the season: render/feathers.js plumageOf)
  const plumage = plumageOf(sp, coatName, COATS[coatName], { male: maleOf(a), winter: a?.winter ?? CREATURE_WX.value.z });
  const m = plumage.male ? 1 : 0;
  const key = fig.data.variants[`${coatName}|${m}`] ? `${coatName}|${m}` : `*|${m}`;
  const { root, refs } = buildParts(fig, key, size, {
    material: (d) => (d.kind === 'feather' ? featherMaterial(plumage, d.part, { L: lin(d.L, size), span0: d.span0, spanK: d.spanK, fold: d.fold }) : plainOf(recolour ? recolour(d) : d)),
  });
  const F = { ...refs, kind: 'bird', species: sp, coat: coatName, pl: COATS[coatName], plumage, root, phase: 0 };
  // (its own build where it differs from its figure's: a magpie's long tail, the tail's mesh drawn as long, tailK)
  if (S.build) {
    F.tailK = S.build.tail ? S.build.tail / F.B.tail : 1;
    F.B = { ...F.B, ...S.build };
  }
  birdBones(F);
  // (WP-ANIMALHEADS3: its face close up: its eyes' iris under a cornea, its round pupils by the light, its eye ring and
  // nictitating membrane, its beak's nares and cere, a bird of prey's brow ridge; at the close rungs only: render/creatureFace.js)
  // (a bird with no face of its own in the rules wears the one its species names, birds.json face)
  closeCreatureFace(F, S.face ?? sp);
  // (its toes and its wings' digits from its rig file's tables: the toes' meshes and the alula skinned to them, the major
  // digit on the feather rays: render/creatureDigits.js, WP-CREATUREDIGITS)
  layBirdDigits(F);
  return F;
}

/** The birds' wings' own numbers: its rig file's tuning (public/examples/rigs/animals.rig.json bird, live). */
const BW = tuned('animals#bird');
/**
 * A bird's skeleton for its clips by keys (FEAT-208, PLAN3 HM): its parts as they are (the body, the neck, the head,
 * the tail, each leg's hip and foot, each wing's shoulder, arm and hand) and its hand's feathers a bone a ray: a bone
 * at each span station of the hand's panel (11 a wing), each under the one before from the wrist, so a turn at one
 * carries the feathers beyond it (the primaries bending under the air). The panel's vertices at a station are its ray's
 * (mergeCreature: userData.vertexBones), so a ray's bend bends the panel between them. F.b names them (rig/beastClips.js
 * bonesOf); F.chains each wing from its shoulder to its tip (the Rig's 🦴 Keys).
 */
function birdBones(F) {
  const b = { body: F.body, neck: F.neck, head: F.head, tail: F.tail };
  F.legs.forEach((l, i) => ((b['hip' + 'LR'[i]] = l.hip), (b['foot' + 'LR'[i]] = l.foot)));
  F.chains = [];
  for (const w of F.wings) {
    const side = w.sgn > 0 ? 'L' : 'R';
    const g = w.handM.geometry, U = g.attributes.uv, P = g.attributes.position;
    const xs = new Map();
    for (let k = 0; k < U.count; k++) {
      const u = Math.round(U.getX(k) * 1e4);
      if (!xs.has(u)) xs.set(u, P.getX(k));
    }
    const us = [...xs.keys()].sort((p, q) => p - q);
    w.rays = [];
    w.rayX = [];
    let parent = w.handM, x0 = 0;
    for (const u of us) {
      const o = new THREE.Object3D();
      o.name = 'ray' + side + w.rays.length;
      o.position.x = xs.get(u) - x0;
      x0 = xs.get(u);
      parent.add(o);
      parent = o;
      w.rays.push(o);
      w.rayX.push(x0);
    }
    const of = new Uint8Array(U.count);
    for (let k = 0; k < U.count; k++) of[k] = us.indexOf(Math.round(U.getX(k) * 1e4));
    w.handM.userData.vertexBones = { bones: w.rays, of };
    b['shoulder' + side] = w.shoulder;
    b['arm' + side] = w.arm;
    b['hand' + side] = w.hand;
    w.rays.forEach((o) => (b[o.name] = o));
    F.chains.push({ id: 'wing' + side, label: (side === 'L' ? 'Left' : 'Right') + ' wing', chain: [w.shoulder, w.hand, ...w.rays.slice(0, -1)], end: w.rays.at(-1) });
  }
  F.b = b;
}
/** Its hand's feathers bent up under the air on the downstroke, down a little on the upstroke (BW.tipFlex at the tip × the beat; 0: the hand rigid). */
function flexRays(F, tip) {
  for (const w of F.wings) {
    const R = w.rays;
    if (!R) continue;
    const n = R.length - 1, sum = (n * (n + 1)) / 2;
    R[0].rotation.set(0, 0, 0);
    // (each joint's share growing to the tip: the shafts stiff at the wrist, supple at their ends)
    for (let i = 1; i <= n; i++) R[i].rotation.set(0, 0, (w.sgn * tip * i) / sum);
  }
}
/** A wingbeat clip played by the wingbeat's phase unless it says otherwise. */
const PHASED = new WeakMap();
const phased = (K) => (!K || K.sync ? K : PHASED.get(K) ?? (PHASED.set(K, { ...K, sync: 'phase' }), PHASED.get(K)));

/** Pose a bird: on the ground (standing, walking, hopping, pecking, preening, alert, wings folded) or in the air (its wingbeat, gliding, soaring, landing). */
function poseBird(F, a, t, dt) {
  const { body, neck, head, tail, wings, legs, L, B } = F;
  const anim = a.anim ?? 'stand';
  const air = !!a.air;
  F.stepGait = null;
  const W = wingbeat(a.species, air ? anim : 'stand');
  F.phase = (F.phase + W.hz * dt) % 1;
  const ph = TAU * F.phase;
  // (flapping: a saved 'wingbeat' clip plays over its wings by this phase, poseAnimal)
  F.flapping = air && W.hz > 0;
  flexRays(F, air ? BW.tipFlex * W.amp * -Math.cos(ph) : 0);
  body.position.set(0, F.rest.bodyY, 0);
  body.rotation.set(0, 0, 0);
  neck.rotation.set(0, 0, 0);
  head.rotation.set(0, 0, 0);
  // (its head where its figure has it: at the end of a goose's long neck, WP-SEABIRDS; the others' 0.05, 0.05)
  head.position.set(0, (B.headAt?.[0] ?? 0.05) * L, (B.headAt?.[1] ?? 0.05) * L);
  tail.rotation.set(0, 0, 0);
  tail.scale.set(1, 1, F.tailK ?? 1);
  // (WP-SEABIRDS: its kind's own moves, birds.json: a penguin's waddle, belly slide and dive, a goose's waddle and grazing
  // neck; the finer of them at its close rungs only, fineRung)
  const Sp = SPECIES[a.species];
  const fine = (F.lodRung ?? 0) <= (Sp?.fineRung ?? -1);
  F.flipperPosed = false;
  for (const l of legs) (l.hip.rotation.x = 0), (l.foot.rotation.x = 0);
  F.preen = null;
  let fold = !air;
  if (air) {
    // in the air: the body level along its flight (root pitch and bank: sim), the legs tucked back
    body.position.y = F.rest.bodyY * 0.4;
    body.position.y -= 0.03 * L * Math.sin(ph) * W.amp;
    for (const l of legs) l.hip.rotation.x = 1.35;
    tail.rotation.x = -0.05;
    const soar = anim === 'soar';
    const land = anim === 'land';
    const dihedral = soar ? 0.16 : anim === 'glide' ? (a.species === 'gull' ? 0.1 : 0.05) : land ? 0.6 : 0.15;
    for (const w of wings) {
      const s = w.sgn;
      const beat = W.amp * Math.sin(ph);
      const up = Math.max(0, Math.cos(ph)) * W.amp; // (the upstroke: the hand swept back, the arm drawn in)
      w.shoulder.rotation.set(land ? -0.35 : 0.05, s * (0.08 + 0.25 * up + (land ? -0.25 : 0)), s * (dihedral + beat * 0.8));
      w.arm.scale.set(1 - 0.2 * up, 1, 1);
      w.handM.scale.z = 1;
      w.hand.position.x = s * w.aLen * (1 - 0.2 * up);
      const gullBend = a.species === 'gull' && anim === 'glide' ? -0.22 : 0;
      w.hand.rotation.set(0, s * (0.05 + 0.5 * up + (soar ? 0 : 0.1)), s * (0.6 * W.amp * Math.sin(ph - 0.7) + gullBend - (soar ? 0.05 : 0)));
      for (const m of w.mats) m.userData.U.uFold.value = 0;
    }
    if (soar || land || anim === 'takeoff') tail.scale.x = soar ? 1.8 : 2.2;
    if (land) {
      // flaring: nose up, the tail down and spread, the legs reaching for it
      body.rotation.x = -0.55;
      tail.rotation.x = 0.4;
      for (const l of legs) (l.hip.rotation.x = -0.35), (l.foot.rotation.x = 0.4);
    }
    if (anim === 'takeoff') for (const l of legs) l.hip.rotation.x = 0.5;
    neck.rotation.x = 0.1;
    // (a goose's long neck stretched out ahead in flight, its head level)
    if (Sp?.flightNeck) (neck.rotation.x = Sp.flightNeck), (head.rotation.x = -Sp.flightNeck);
  } else {
    // on the ground (on its perch): upright by its build, the wings folded along its back
    body.rotation.x = B.stand;
    head.rotation.x = -B.stand * 0.9;
    tail.rotation.x = -B.stand * 0.4 + 0.15 - (B.tailUp ?? 0);
    for (const l of legs) l.hip.rotation.x = -B.stand;
    const v = a.speed ?? 0;
    const gait = gaitOf(a.species, v);
    // (its steps' gait, for its toes: render/creatureDigits.js birdWant)
    F.stepGait = gait !== 'stand' && gait !== 'fly' ? gait : null;
    if (gait !== 'stand' && gait !== 'fly') {
      if (gait === 'hop') {
        // both feet together: up and down in bounds
        F.hopPh = ((F.hopPh ?? 0) + (v * dt) / (0.25 * L + 0.08)) % 1;
        const h = Math.max(0, Math.sin(TAU * F.hopPh));
        body.position.y += 0.12 * L * h;
        for (const l of legs) l.hip.rotation.x += 0.4 * h;
      } else if (Sp?.waddle) {
        // a waddle (WP-SEABIRDS): short steps, the body rocked from foot to foot about the way it faces (its stand's lean
        // taken out: a penguin upright rocks about its own length), lifted a little at each step; close up the lifted foot's
        // toes raised, the head held level against the rock, a goose's neck pumped
        const Wd = Sp.waddle;
        F.walkPh = ((F.walkPh ?? 0) + (v * dt) / (Wd.stride * L + 0.04)) % 1;
        const g = TAU * F.walkPh, sg = Math.sin(g);
        legs[0].hip.rotation.x += Wd.step * sg;
        legs[1].hip.rotation.x -= Wd.step * sg;
        body.rotation.y = Wd.sway * Math.sin(B.stand) * sg;
        body.rotation.z = Wd.sway * Math.cos(B.stand) * sg;
        body.position.y += Wd.lift * L * Math.abs(Math.cos(g));
        if (v > Sp.gaits.trot && Wd.lean) body.rotation.x += Wd.lean;
        if (Wd.neck) head.position.z += Wd.neck * L * Math.sin(g * 2);
        if (fine) {
          legs[0].foot.rotation.x = Wd.feet * Math.max(0, sg);
          legs[1].foot.rotation.x = Wd.feet * Math.max(0, -sg);
          head.rotation.z = -Wd.sway * sg;
        }
      } else {
        // the steps: one foot then the other; a pigeon's head jerked on and held at each step
        F.walkPh = ((F.walkPh ?? 0) + (v * dt) / (0.22 * L + 0.04)) % 1;
        const g = TAU * F.walkPh;
        legs[0].hip.rotation.x += 0.45 * Math.sin(g);
        legs[1].hip.rotation.x -= 0.45 * Math.sin(g);
        body.rotation.z = 0.06 * Math.sin(g);
        if (a.species === 'pigeon') head.position.z += 0.06 * L * (((F.walkPh * 2) % 1) < 0.5 ? (F.walkPh * 2) % 1 : 0.5 - (((F.walkPh * 2) % 1) - 0.5) * 3);
        else head.position.z += 0.02 * L * Math.sin(g * 2);
      }
    }
    switch (anim) {
      case 'peck': {
        // head down to the ground and back, a peck at a time
        const k = Math.max(0, Math.sin(t * 5 + (a.seed ?? 0) * 9));
        body.rotation.x = B.stand * 0.3 + 0.35 * k;
        // (an upright bird bows from its stand, its feet kept on the ground: a penguin's, birds.json peck.bow)
        const bow = Sp?.peck?.bow;
        if (bow != null) {
          const hp = legs[0].hip.position, th = B.stand + bow * k;
          body.rotation.x = th;
          body.position.y -= hp.y * Math.cos(th) - hp.z * Math.sin(th) - (hp.y * Math.cos(B.stand) - hp.z * Math.sin(B.stand));
          for (const l of legs) l.hip.rotation.x = -th;
        }
        // (a goose's long neck down to the grass, its bill to it: birds.json peck)
        neck.rotation.x = (Sp?.peck?.neck ?? 0.9) * k;
        head.rotation.x = (Sp?.peck?.head ?? 0.4) * k;
        break;
      }
      case 'preen': {
        // the head turned back into a wing's feathers, the beak drawn through one feather from its root to its tip,
        // nibbling, then the next; one side a while, then the other (WP-BIRDS3: sim/birdLife.js preenStroke; the feather
        // it is on lifted and drawn out, render/feathers.js)
        const st = preenStroke(t, a.seed ?? 0, BIRD_PREEN);
        neck.rotation.set(0.3, st.side * st.yaw, 0);
        head.rotation.set(st.pitch, 0, 0);
        F.preen = st;
        break;
      }
      case 'alert': {
        // neck up, still, watching
        neck.rotation.x = -0.3;
        head.position.y += 0.04 * L;
        break;
      }
      default:
        // looking round now and then, in quick turns of the head (FEAT-360: within its kind's look, an owl's far round:
        // animals.rig.json bird look.yaw × look.glance, its species' own; sim/neckTurn.js kindLookMax)
        head.rotation.y = birdGlance(a.species) * Math.sin(Math.floor(t * 0.7 + (a.seed ?? 0) * 13) * 2.3);
    }
  }
  // afloat (a mallard on water, WP-BIRDS3: sim/animals.js floatOn): low in the water, level, its legs tucked under it,
  // paddling as it goes; dabbling when it pecks
  if (a.swimming && !air) {
    body.position.y = F.rest.bodyY * BIRD_SWIM.bodyK;
    if (anim !== 'peck') body.rotation.x = B.stand * 0.25;
    body.rotation.z = 0;
    head.position.z = 0.05 * L;
    const pad = (a.speed ?? 0) > 0.05 ? Math.sin(t * 7 + (a.seed ?? 0) * 5) : 0;
    legs[0].hip.rotation.x = 1.1 + 0.45 * pad;
    legs[1].hip.rotation.x = 1.1 - 0.45 * pad;
  }
  // a penguin's own moves (WP-SEABIRDS): its flippers at its sides, out as it waddles and runs; a belly slide; a dive
  if (B.flipper && !air) poseSeabird(F, a, Sp, t, dt, fine);
  if (fold && !F.flipperPosed)
    for (const w of wings) {
      const s = w.sgn;
      // (along its back and flank: the arm drawn in, the feathers stacked, the hand back over the rump)
      w.shoulder.rotation.set(B.fold[0], s * B.fold[1], s * B.fold[2]);
      w.arm.scale.set(0.45, 1, 0.6);
      w.handM.scale.z = 0.7;
      w.hand.position.x = s * w.aLen * 0.45;
      w.hand.rotation.set(0, s * 0.12, s * 0.05);
      for (const m of w.mats) m.userData.U.uFold.value = 1;
    }
  // poultry running: the wings half open, flapping (PLAN3 FK)
  if (!air && Sp?.grounded && !B.flipper && (a.speed ?? 0) > Sp.gaits.trot)
    for (const w of wings) {
      const s = w.sgn, fl = Math.sin(t * 17 + (a.seed ?? 0) * 5);
      w.shoulder.rotation.set(0.15, s * 0.35, s * (0.35 + 0.55 * fl));
      w.arm.scale.set(0.9, 1, 1);
      w.handM.scale.z = 1;
      w.hand.position.x = s * w.aLen * 0.9;
      w.hand.rotation.set(0, s * 0.35, s * 0.3 * Math.sin(t * 17 - 0.7));
      for (const m of w.mats) m.userData.U.uFold.value = 0;
    }
}

const _fd = new THREE.Vector3(), _fc = new THREE.Vector3(), _fx = new THREE.Vector3(), _fy = new THREE.Vector3(), _fz = new THREE.Vector3(), _fm = new THREE.Matrix4();
const _down = new THREE.Vector3(), _rear = new THREE.Vector3();
/**
 * A flipper's turn (WP-SEABIRDS): its span out from hanging along down (out rad: 0 down, π/2 straight out to its side),
 * swung toward rear (swing rad), its leading edge forward (its chord along rear) turned about its span by twist; down and
 * rear in the body's frame. Its arm and hand straight and flat: a stiff flipper.
 */
function poseFlipper(w, out, swing, twist, down, rear) {
  const s = w.sgn;
  _fd.set(s * Math.sin(out) * Math.cos(swing), 0, 0).addScaledVector(down, Math.cos(out) * Math.cos(swing)).addScaledVector(rear, Math.sin(swing)).normalize();
  _fc.copy(rear).addScaledVector(_fd, -rear.dot(_fd)).normalize();
  // (turned about its span: the right one the other way, mirrored)
  const tw = s * twist;
  _fz.crossVectors(_fd, _fc).multiplyScalar(Math.sin(tw)).addScaledVector(_fc, Math.cos(tw)).negate();
  _fx.copy(_fd).multiplyScalar(s);
  _fy.crossVectors(_fz, _fx);
  w.shoulder.quaternion.setFromRotationMatrix(_fm.makeBasis(_fx, _fy, _fz));
  w.arm.scale.set(1, 1, 1);
  w.handM.scale.z = 1;
  w.hand.position.x = s * w.aLen;
  w.hand.rotation.set(0, 0, 0);
  for (const m of w.mats) m.userData.U.uFold.value = 0;
}
/** The way a penguin slides on its belly when it runs (by its seed: a share of a colony). */
const slides = (a, Sp) => !!Sp.slide && (Math.abs(Math.sin((a.seed ?? 0.37) * 7919.3)) * 1e4) % 1 < Sp.slide.share;
/**
 * A penguin on the ground or in the water (WP-SEABIRDS; birds.json flipper, slide, dive): standing, its flippers hanging
 * at its sides a little out; waddling, held out and swinging against its rock; running, out wide (or, a share of them, a
 * belly slide: on its belly, its flippers pushing and its feet kicking, its head up); swimming under, level, porpoising,
 * its flippers beating as wings (turned through the stroke close up), its feet trailing.
 */
function poseSeabird(F, a, Sp, t, dt, fine) {
  const { body, neck, head, tail, wings, legs, L, B } = F;
  const v = a.speed ?? 0, Fl = Sp.flipper;
  F.flipperPosed = true;
  if (a.swimming) {
    const D = Sp.dive;
    if (!D || v < D.from) {
      // afloat, resting: its flippers at its sides
      _down.set(0, 0, -1), _rear.set(0, 1, 0);
      for (const w of wings) poseFlipper(w, Fl.hang, 0, 0, _down, _rear);
      return;
    }
    // under: level, porpoising (deeper, then up to the surface), its flippers beating up and down as wings
    const pp = Math.sin(TAU * D.porpoiseHz * t + (a.seed ?? 0) * 7);
    body.position.y = F.rest.bodyY * BIRD_SWIM.bodyK - D.depth * L * (0.5 + 0.5 * pp);
    body.rotation.set(-D.pitch * Math.cos(TAU * D.porpoiseHz * t + (a.seed ?? 0) * 7), 0, 0);
    head.rotation.set(0, 0, 0);
    head.position.z = (B.headAt?.[1] ?? 0.05) * L;
    neck.rotation.set(0, 0, 0);
    tail.rotation.x = 0;
    F.swimPh = ((F.swimPh ?? 0) + D.hz * dt) % 1;
    const ph = TAU * F.swimPh;
    _down.set(0, -1, 0), _rear.set(0, 0, -1);
    for (const w of wings) poseFlipper(w, Math.PI / 2 - D.beat * Math.sin(ph), D.sweep, fine ? D.twist * Math.cos(ph) : 0, _down, _rear);
    for (const l of legs) (l.hip.rotation.x = 1.4), (l.foot.rotation.x = 0.6);
    return;
  }
  const run = v > Sp.gaits.trot;
  if (run && slides(a, Sp)) {
    // a belly slide: on its belly (its egg's depth under it), level; its flippers pushing back, its feet kicking behind
    const S = Sp.slide, ph = TAU * S.hz * t + (a.seed ?? 0) * 5;
    body.position.y = (B.body?.[1] ?? 0.105) * L;
    body.rotation.set(0, 0, 0);
    neck.rotation.set(-S.head * 0.5, 0, 0);
    head.rotation.set(-S.head * 0.5, 0, 0);
    tail.rotation.x = 0.1;
    legs[0].hip.rotation.x = 1.4 + S.kick * Math.sin(ph);
    legs[1].hip.rotation.x = 1.4 - S.kick * Math.sin(ph);
    for (const l of legs) l.foot.rotation.x = 0.6;
    _down.set(0, -1, 0), _rear.set(0, 0, -1);
    for (const w of wings) poseFlipper(w, Math.PI / 2 - 0.35, S.push * (0.5 + 0.5 * Math.sin(ph)), 0, _down, _rear);
    return;
  }
  // on its feet: upright, its flippers at its sides (the body's way down along it, its back behind it)
  const walking = F.stepGait != null;
  const out = run ? Fl.run : walking ? Fl.walk : Fl.hang;
  const sw = walking ? Fl.swing * Math.sin(TAU * (F.walkPh ?? 0)) : 0;
  _down.set(0, 0, -1), _rear.set(0, 1, 0);
  for (const w of wings) poseFlipper(w, out + (fine && walking ? 0.5 * Fl.swing * w.sgn * Math.sin(TAU * (F.walkPh ?? 0)) : 0), sw, fine ? Fl.twist * (run ? 1 : 0.4) : 0, _down, _rear);
}

/** The bodies of these species read from their files (the hoofed: render/beasts.js; of parts: PARTS_FIGURES). → Promise. */
export function animalFiguresReady(species) {
  const sp = [...new Set(species)];
  return Promise.all([beastFiguresReady(sp.filter((k) => BEAST_SPECIES.includes(k))), partFiguresReady(sp.map(partsFigureOf).filter(Boolean))]);
}

export class AnimalRenderer {
  constructor(parent) {
    // (all of them in a group: left out of the water's mirror at once, view.mirrorSkip)
    this.group = new THREE.Group();
    parent.add(this.group);
    this.parent = this.group;
    this.figs = new Map();
    // the birds' feathers close up by the tier (render/feathers.js; PLAN3 FK)
    this.feathers = new FeatherRenderer(this.group);
    // the furred ones' guard-hair cards close up by the tier (render/coatCards.js; FEAT-334): their share of its budget
    this.coatCards = new CoatCardRung(COAT_RULES.share.animals);
    // a beast killed in play going limp: its ragdoll from its rig file, its bones following it, frozen at rest (render/beastLimp.js, WP-BEASTLIMP)
    this.limp = new BeastLimp();
  }
  /** The scene ready once its animals' bodies of parts are in (render/sceneReady.js: a page fetches them). */
  filesReady(world) {
    for (const sp of new Set((world?.animals ?? []).map((a) => a.species))) {
      const id = partsFigureOf(sp);
      if (id && (partFigure(id), !partFigureSettled(id))) return false;
    }
    return true;
  }
  /** The tier's feathers (render/quality.js TIER_SECTIONS.feathers). */
  setTier(name) {
    this.feathers?.setTier(name);
    this.coatCards.setTier(name);
  }
  /**
   * eye: the camera (in the world's frame). Far off they are drawn cheaply: built only once they
   * come within sight, their fur in fewer shells, no shadows; beyond HIDE_AT (by their kind) not
   * at all; a mouse in its nest neither.
   */
  update(world, time, dt, eye = null, sim = null) {
    const A = world?.animals ?? [];
    const seen = new Set();
    if (!this.limp.world || this.limp.of$ !== world) this.limp.setWorld(world);
    const furred = [];
    // (the bodies read from files: every species of the world's asked for at once, render/beasts.js)
    if (A.length !== this.asked) {
      this.asked = A.length;
      for (const sp of new Set(A.map((a) => a.species))) if (BEAST_SPECIES.includes(sp)) beastFigure(sp);
      else if (partsFigureOf(sp)) partFigure(partsFigureOf(sp));
    }
    for (const a of A) {
      seen.add(a);
      let F = this.figs.get(a);
      // (its body an object of the library that came in after it was built: built again, with it)
      if (F && a.meshId && !F.fitted && fittedEntry(a)) {
        dropTack(F);
        this.parent.remove(F.root);
        F.root.traverse((o) => o.skeleton?.dispose());
        this.limp.drop(F);
        this.figs.delete(a);
        F = null;
      }
      const kind = SPECIES[a.species]?.kind ?? 'feline';
      const d = eye ? Math.hypot(eye.x - a.p[0], eye.y - a.p[1], eye.z - a.p[2]) : 0;
      // (a ridden one: drawn as far as its riders are, they are not left riding the air: FEAT-278; a.drawn tells
      // render/enemies.js whether it is, so a rider shows and hides with his mount)
      const ridden = !!a.riders?.some((e) => e && !e.dead);
      if ((!ridden && d > (HIDE_AT[kind] ?? 90) * (a.size ?? 1) ** 0.5) || a.hidden || a.dormant) {
        if (F) F.root.visible = false;
        a.drawn = false;
        continue;
      }
      if (!F) {
        F = buildAnimal(a.species, a.coat, a.size ?? 1, a);
        a.drawn = !!F;
        if (!F) continue; // (its body's file still coming)
        // (its rest frames kept for its ragdoll, before it is first posed: render/beastLimp.js)
        this.limp.built(F, a.species);
        // (its parts drawn together: a few draws where there were twenty or thirty; a snake is
        // one mesh already, rebuilt along where it lies)
        if (F.beast) {
          // (skinned already: its two draws)
        } else if (!F.world && this.merge !== false) mergeCreature(F);
        else {
          F.shells = [];
          F.root.traverse((o) => o.isInstancedMesh && F.shells.push(o));
          F.casters = [];
          F.root.traverse((o) => o.isMesh && o.castShadow && F.casters.push(o));
        }
        this.parent.add(F.root);
        this.figs.set(a, F);
        F.cullR = F.beast ? F.cullR : F.merged?.[0]?.boundingSphere?.radius ?? 1;
        // (behind a wall or a hill as the eye sees it: left out of the eye's draws, render/culling.js; a snake lies in the world's frame)
        if (!F.world) occludee(F.root, { center: [0, (F.cullR * 0.5) / (F.root.scale.y || 1), 0], radius: Math.max(0.3, F.cullR * 1.15), kind: 'animal', pad: 0.2 });
      }
      // out of the view: not posed, not drawn, its matrices not updated (view.js lazyMatrices; render/lod.js: the
      // view's frustum, as the figures are culled; none in a test without one)
      const out = !F.world && detail.inView && !detail.inView(a.p[0], a.p[1], a.p[2], F.cullR);
      F.root.visible = !out;
      a.drawn = true;
      if (out) continue;
      // (fewer shells of fur, and no shadow, the farther off)
      const lod = animalLod(d);
      // (its feet planted by IK only near: rig/beastClips.js footLock)
      F.footLock = lod === 0;
      // (its rung: its feet or paws fitted to the ground at the close ones, rig/beastGround.js; the rules' lod, WP-ANIM3)
      F.lodRung = lod;
      // (its distance from the eye: its feet or paws fitted within the tier's close range, WP-HANDLOD; none without an eye)
      F.fitDist = eye ? d : null;
      if (F.lod !== lod && F.setLod) (F.lod = lod), F.setLod(lod);
      if (F.lod !== lod) {
        F.lod = lod;
        for (const m of F.shells) setShells(m, SHELL_LOD[lod]);
        for (const m of F.casters) m.castShadow = lod < 2 && !(kind === 'mouse' || (kind === 'bird' && lod > 0));
        for (const m of F.details ?? []) m.visible = lod < 2;
        // (WP-ANIMALFIX: its nose leather at the close rungs only, fur.json nose.lodMax: render/noseLeather.js)
        noseLeatherLod(F, lod);
        // (WP-ANIMALHEADS: its close face at the close rungs only, creatureFace.json lodMax: render/creatureFace.js)
        creatureFaceLod(F, lod);
      }
      // (WP-ANIMALHEADS: its pupils by the light at its eyes while its close face is drawn)
      // (WP-ANIMALFACE2: the made pupils by its mood too; a bird's nictitating membrane swept across as it blinks)
      if (F.face) creatureFaceMood(F, a, dt), creatureFaceLight(F, dt), creatureFaceBlink(F, dt, a);
      // (WP-FURCLOSE2: the close rung's shells between the far rungs' within the rules' shells.near: render/furClose.js)
      if (lod === 0) {
        const near = eye ? d : null;
        for (const m of F.shells) setShellCount(m, shellsAt(SHELLS, near));
        F.setClose?.(shellsAt(2, near) > 2);
      }
      if (F.world) {
        // (a snake: its body in the world's frame, rebuilt along where it lies)
        poseSnake(F, a, time, dt);
        continue;
      }
      // (killed in play: its death clip's first frames upright, then limp, its bones its ragdoll's, then frozen where it lies;
      // else, or past the rules' count, its death clip on its side as before: render/beastLimp.js, WP-BEASTLIMP)
      const limp = this.limp.of(F, a, d, dt);
      if (limp === 'limp' || limp === 'frozen') {
        if (!F.fitted && (F.beast || F.shells?.length)) furred.push({ F, a, d, size: a.size ?? 1, length: F.cullR ?? 1 });
        if (F.groomed !== undefined && !F.root.userData.occluded) updateCreatureFur(F, dt, a.wx);
        continue;
      }
      const side = a.dead && !limp;
      F.root.position.set(a.p[0], a.p[1], a.p[2]);
      F.root.rotation.set(a.dead ? 0 : (a.pitch ?? 0), a.yaw ?? 0, side ? Math.PI / 2 : a.air ? (a.roll ?? 0) : 0, 'YXZ');
      if (F.beast && side) F.root.position.y += F.T.width * (a.size ?? 1); // (on its side: its flank on the ground)
      // (a cat's mood close up by the tier: sim/animalLife.js, render/quality.js TIER_SECTIONS.animalLife)
      if (F.kind === 'feline') {
        const T = LIVE.animalLife ?? MOOD_NEAR;
        F.moodL = { mood: d < T.mood, twitch: d < T.twitch, hackles: d < T.hackles, face: d < T.face };
      }
      // (a gait or a clip previewed in Edit world, editor/creatureGaits.js: on its own clock, at its rate)
      const pv = a.preview, pdt = pv ? dt * (pv.rate ?? 1) : dt, pt = pv ? (pv.t = (pv.t ?? 0) + pdt) : time;
      poseAnimal(F, a.dead ? { species: a.species, anim: F.beast ? 'dead' : 'lie', speed: 0 } : a, pt, pdt);
      // (a beast's four hooves on the ground under them, its body pitched up a slope: near only, rig/beastGround.js, AAA-23)
      if (limp) {
        // (its death clip's first frames: on its feet as it was, not grounded)
      } else if (F.beast) groundBeast(F, a, groundProbeOf(world), pdt);
      // (a cat's, a rabbit's, a squirrel's, a mouse's paws on it too, its legs within its rig's ranges: rig/beastGround.js groundParted, AAA-23)
      else if (F.legs && F.kind !== 'bird') groundParted(F, a, groundProbeOf(world), pdt);
      // (its toes, hooves and wing digits up close by its rung: render/creatureDigits.js, WP-CREATUREDIGITS)
      if (F.digits && !limp) poseAnimalDigits(F, a, eye ? d : null, pdt);
      // (a horse's saddle, bridle, reins and saddlebags, its kit's: render/animalTack.js, FEAT-461)
      if (F.beast && !F.fitted && wearTack(F, a)) updateTack(F, a, { rung: lod, dist: d });
      // (its coat's cards close up, render/coatCards.js: the near ones, within the tier's budget; FEAT-334)
      if (F.kind !== 'bird' && !F.fitted && (F.beast || F.shells?.length)) furred.push({ F, a, d, size: a.size ?? 1, length: F.cullR ?? 1 });
      // (its groom, render/furGroom.js: its coat by the brushes; the wind and its motion through it; the weather, a.wx)
      if (F.shells?.length && F.groomed !== (a.groom ?? groomPresetOf(a.species, a.coat))) applyAnimalGroom(F, a);
      // (a hoofed beast's or a fox's: its kind's coat's, its own groom over it, WP-GROOM2 render/beasts.js setBeastGroom; its cards made again)
      else if (F.beast && !F.fitted && F.T && F.groomOwn !== (a.groom ?? null)) {
        if (!F.T.bare) setBeastGroom(F, a.groom ?? null);
        else F.groomOwn = a.groom ?? null;
        dropCoatCards(F);
      }
      // (hidden behind the world: its fur is not seen, its shadow has none: not moved)
      if (F.groomed !== undefined && !F.root.userData.occluded) updateCreatureFur(F, dt, a.wx);
    }
    // (the limp ones' ragdolls stepped, their bones set; the still ones frozen)
    this.limp.step(dt);
    this.coatStats = this.coatCards.apply(furred, (F, e) => animalCoatCards(F, e.a));
    // the feathers: cards on the nearest birds, the shading's state on the others near (render/feathers.js)
    if (this.feathers) this.featherStats = this.feathers.update(world, this.figs, eye, dt, time, sim);
    for (const [a, F] of this.figs)
      if (!seen.has(a)) {
        this.limp.drop(F);
        dropTack(F); // (its tack's geometries and materials shared: out before the rest is disposed)
        this.parent.remove(F.root);
        F.root.traverse((o) => {
          if (o.userData.shared) return void o.skeleton?.dispose(); // (a beast's geometry and materials: its species', shared)
          o.geometry?.dispose();
          if (o.userData.fittedMaterial) return void o.skeleton?.dispose(); // (a fitted body's material: the library's, shared)
          if (o.material && o.material !== DARK && o.material !== PINK) o.material.dispose?.();
          o.skeleton?.dispose();
        });
        this.figs.delete(a);
      }
  }
}

/**
 * An animal's coat from its groom (sim/groom.js: its species' and coat's by default, the brushes' over it): its own,
 * else its species' preset where one is kept (FEAT-180, sim/groomPresets.js); render/furGroom.js.
 */
export function applyAnimalGroom(F, a) {
  const g = a.groom ?? groomPresetOf(a.species, a.coat);
  F.groomed = g;
  return applyCreatureGroom(F, 'animal', { species: a.species, coat: a.coat, size: a.size }, g, { SPECIES });
}

/**
 * An animal's coat cards made (render/coatCards.js; FEAT-334): by its groom (its own, else its species' coat in its
 * entry; a hoofed one's own over its kind's coat, only the fields it sets, WP-GROOM2); a hoofed one's over its hide (its
 * pattern's patches with them), the others' over their merged fur. false: not yet (the coats not read), or none (a bare coat).
 */
function animalCoatCards(F, a) {
  if (!coatsRead()) return false;
  const coat = a.coat ?? SPECIES[a.species]?.coats?.[0];
  const regions = creatureRegions('animal', { species: a.species, coat, size: a.size }, a.groom ?? null, { SPECIES }, { overKind: !!F.beast });
  if (F.beast) {
    const C = COATS[coat] ?? {};
    return buildBeastCards(F, regions, { own: !!a.groom, pattern: (C.pattern ?? 20) - 20, patch: C.stripe });
  }
  return buildMergedCards(F, regions, (a.seed ?? 1) * 7919);
}

/**
 * An animal's digits this frame (after its pose and its ground fit; FEAT-202, WP-CREATUREDIGITS; render/creatureDigits.js):
 * a big cat's toes with its stride (the parted gaits' phases) and its acts (its claws out to strike or climb, curled
 * asleep), a bird's toes and wing digits with its wingbeat and its steps, a hoofed beast's hooves with its legs' folds;
 * by its rung from the eye (dist null: none, the far rungs'), nothing done far off.
 */
export function poseAnimalDigits(F, a, dist, dt) {
  if (F.beast) {
    const rung = creatureRung('hoof', dist);
    if (!digitsActive(F, rung)) return 0;
    return stepDigits(F, rung, hoofWant(F, a.dead ? 'dead' : a.anim ?? 'stand'), dt);
  }
  if (F.kind === 'bird') {
    const rung = creatureRung('bird', dist);
    if (!digitsActive(F, rung)) return 0;
    return stepDigits(F, rung, birdWant(F, a), dt);
  }
  const kind = F.digits?.kind;
  if (kind !== 'cat' && kind !== 'dog') return 0;
  const rung = creatureRung(kind, dist);
  if (!digitsActive(F, rung)) return 0;
  const gait = F.gait && F.gait !== 'stand' && !a.dead ? F.gait : null;
  const legs = quadLegs(F, gait ? PT.phases[gait] ?? PT.phases.walk : null, gait, CREATURE_DIGITS.quad[kind], (F.legState ??= {}));
  return stepDigits(F, rung, quadWant(F, kind, legs, a.dead ? 'lie' : a.anim ?? 'stand', !!a.asleep), dt);
}

/** The level of detail of an animal d m off: 0 close, 1, 2 far (fewer shells of fur; no shadow; no small parts). */
export const animalLod = (d) => (d < 12 * LIVE.creatureLod ? 0 : d < 30 * LIVE.creatureLod ? 1 : 2);
/** The shells of fur drawn at each level. */
export const SHELL_LOD = [SHELLS, 4, 2];
function setShells(m, n) {
  if (m.isInstancedMesh) m.count = n;
  else m.geometry.instanceCount = n;
}

/** Plain parts (a nose, the eyes, a beak, the legs): a standard material, nothing of its own in its shader. */
function isPlain(m) {
  return m.isMeshStandardMaterial && !m.isMeshPhysicalMaterial && !m.map && !m.transparent && !m.userData.fur && !m.userData.feather && m.onBeforeCompile === THREE.Material.prototype.onBeforeCompile;
}

/** One material for all of a creature's plain parts: their colours, roughness, metalness and glow by vertex. */
function plainMaterial(side) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, side });
  patchShader(m, 'animals:1632', (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aPlain;\nattribute vec3 aEmis;\nvarying vec2 vPlain;\nvarying vec3 vEmis;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlain = aPlain;\nvEmis = aEmis;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vPlain;\nvarying vec3 vEmis;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = vPlain.x;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = vPlain.y;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vEmis;');
  });
  m.customProgramCacheKey = () => 'animal-plain-merged-v1';
  return m;
}

const _rootInv = new THREE.Matrix4();
const _rel = new THREE.Matrix4();
const _pv = new THREE.Vector3();
const _pn = new THREE.Vector3();
const _m3 = new THREE.Matrix3();
const _nm = new THREE.Matrix3();
const IDENTITY = new THREE.Matrix4();

/**
 * A creature's parts drawn together (draw calls: the CPU's cost of a frame, not the triangles).
 * Each part stays where it is in the creature's hierarchy, posed as before, but no longer drawn
 * itself: it is a bone of a skinned mesh (rigidly: each vertex wholly its part's), one for all of
 * its fur (every shell of it one instanced draw; each part's fur length, pattern and strands by
 * vertex), one for a bird's feathers, one for its plain parts (nose, eyes, beak, legs: their
 * colours by vertex), one for the small parts given up far off (F.details), and one for any other
 * material. A cat of 32 meshes is 2 draws, a bird of 22 is 4; and they are culled by a sphere round
 * the creature (the fur's shells were drawn wherever it was).
 *
 * Kept apart: what is switched on and off in a pose (a tongue). Sets F.shells (the fur, its
 * shells by the level of detail), F.casters, F.details and a bird's wings' materials (their fold).
 */
export function mergeCreature(F) {
  const root = F.root;
  root.updateMatrixWorld(true);
  _rootInv.copy(root.matrixWorld).invert();
  const keep = new Set();
  if (F.tongue) F.tongue.traverse((o) => keep.add(o));
  const detail = new Set(F.details ?? []);
  // (WP-ANIMALFIX: its nose's plain twin merged with the plain parts, drawn past the close rungs: render/noseLeather.js)
  if (F.noseFar) F.noseFar.visible = true;
  // (WP-ANIMALHEADS: its eyes' plain twins merged with the plain parts; its close face's parts each material a draw of its
  // own, hidden past the close rungs: render/creatureFace.js)
  for (const t of F.face?.twins ?? []) t.visible = true;
  for (const o of F.face?.extras ?? []) o.visible = true;
  const faceParts = F.faceParts ?? new Set();
  const groups = new Map();
  root.traverse((o) => {
    if (!o.isMesh || keep.has(o) || o.isSkinnedMesh || Array.isArray(o.material)) return;
    for (let p = o; p && p !== root; p = p.parent) if (!p.visible) return;
    const m = o.material;
    const kind = faceParts.has(o) ? 'face' : m.userData.fur ? 'fur' : m.userData.feather ? 'feather' : isPlain(m) ? 'plain' : 'mat';
    const key = (kind === 'mat' ? m.uuid : kind === 'face' ? 'face' + m.uuid : kind === 'plain' ? 'plain' + m.side : kind) + (detail.has(o) ? '|d' : '');
    const g = groups.get(key) ?? groups.set(key, { kind, detail: detail.has(o), list: [] }).get(key);
    g.list.push(o);
  });
  F.shells = [];
  F.casters = [];
  F.details = [];
  F.merged = [];
  if (F.face) (F.faceDraws = []), (F.faceMerged = new Map());
  const box = new THREE.Box3();
  // (one skeleton for all its meshes: its bones' matrices uploaded once a frame, not once each)
  const bones = [...groups.values()].flatMap((g) => g.list);
  // (a part's vertices on bones of their own: a bird's hand panel on its feathers' rays, birdBones; a paw's on its toes,
  // render/creatureDigits.js: userData.digitSkin, each such bone's inverse its place in the part at rest, so its vertices
  // stay in the part's frame and blend two bones)
  for (const o of [...bones]) for (const r of [...(o.userData.vertexBones?.bones ?? []), ...(o.userData.digitSkin?.bones ?? [])]) if (!bones.includes(r)) bones.push(r);
  const boneOf = new Map(bones.map((o, k) => [o, k]));
  const skeleton = new THREE.Skeleton(bones, bones.map(() => IDENTITY.clone()));
  for (const o of bones) for (const r of o.userData?.digitSkin?.bones ?? []) skeleton.boneInverses[boneOf.get(r)].copy(r.matrixWorld).invert().multiply(o.matrixWorld);
  for (const { kind, detail: isDetail, list } of groups.values()) {
    let nv = 0;
    let ni = 0;
    for (const o of list) {
      const g = o.geometry;
      nv += g.attributes.position.count;
      ni += g.index ? g.index.count : g.attributes.position.count;
    }
    const pos = new Float32Array(nv * 3);
    const nrm = new Float32Array(nv * 3);
    // (a close face's part its texture's uv too: the iris's, render/creatureFace.js)
    const uv = kind === 'feather' || (kind === 'face' && list.some((o) => o.geometry.attributes.uv && o.material.map)) ? new Float32Array(nv * 2) : null;
    const si = new Uint16Array(nv * 4);
    const sw = new Float32Array(nv * 4);
    const A = kind === 'fur' ? new Float32Array(nv * 4) : kind === 'feather' ? new Float32Array(nv * 4) : kind === 'plain' ? new Float32Array(nv * 3) : null; // fur aFurA, feather aFeat, plain colour
    const B = kind === 'fur' ? new Float32Array(nv * 2) : kind === 'plain' ? new Float32Array(nv * 2) : null; // fur aFurB, plain aPlain
    const E = kind === 'plain' ? new Float32Array(nv * 3) : null;
    // (the fur: each vertex's place and normal in the creature's rest frame, its part and its part's frame, for its groom: render/furGroom.js)
    // (face: the fur's own length share there, render/furClose.js shortFaceFur's aFurK: the coat cards none where it is short)
    const GR = kind === 'fur' ? { rest: new Float32Array(nv * 3), nrm: new Float32Array(nv * 3), part: new Uint8Array(nv), bone: new Uint16Array(nv), rot: new Float32Array(bones.length * 9), face: new Float32Array(nv).fill(1) } : null;
    const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
    let v0 = 0;
    let i0 = 0;
    list.forEach((o) => {
      const bone = boneOf.get(o);
      const g = o.geometry;
      const P = g.attributes.position;
      const N = g.attributes.normal;
      const T = g.attributes.uv;
      const n = P.count;
      _rel.multiplyMatrices(_rootInv, o.matrixWorld);
      const mat = o.material;
      const fu = mat.userData.fur;
      const fe = mat.userData.feather;
      // (its vertices each on its own bone, in that bone's frame: userData.vertexBones)
      const VB = o.userData.vertexBones;
      const FK = kind === 'fur' ? g.attributes.aFurK : null;
      // (WP-ANIMALHEADS: a part's own part by vertex, an ear's pale front: render/creatureFace.js)
      const FP = kind === 'fur' ? g.attributes.aFurPart : null;
      const vbM = VB ? VB.bones.map((r) => new THREE.Matrix4().copy(r.matrixWorld).invert().multiply(o.matrixWorld)) : null;
      const vbN = vbM ? vbM.map((m) => new THREE.Matrix3().getNormalMatrix(m)) : null;
      const vbI = VB ? VB.bones.map((r) => boneOf.get(r)) : null;
      // (its vertices on its digits' bones too, two a vertex: render/creatureDigits.js; 0 the part, j + 1 the digit bone j)
      const DS = VB ? null : o.userData.digitSkin;
      const dsI = DS ? [bone, ...DS.bones.map((r) => boneOf.get(r))] : null;
      if (GR) {
        _m3.setFromMatrix4(_rel);
        const e = _m3.elements;
        // (its rotation, columns normalized: the comb from the rest frame into the part's)
        for (let c = 0; c < 3; c++) {
          const l = Math.hypot(e[c * 3], e[c * 3 + 1], e[c * 3 + 2]) || 1;
          for (let r = 0; r < 3; r++) GR.rot[bone * 9 + c * 3 + r] = e[c * 3 + r] / l;
        }
        _nm.getNormalMatrix(_rel);
      }
      for (let k = 0; k < n; k++) {
        const v = v0 + k;
        pos[v * 3] = P.getX(k);
        pos[v * 3 + 1] = P.getY(k);
        pos[v * 3 + 2] = P.getZ(k);
        if (N) {
          nrm[v * 3] = N.getX(k);
          nrm[v * 3 + 1] = N.getY(k);
          nrm[v * 3 + 2] = N.getZ(k);
        }
        if (VB) {
          const j = VB.of[k];
          _pv.fromArray(pos, v * 3).applyMatrix4(vbM[j]).toArray(pos, v * 3);
          if (N) _pn.fromArray(nrm, v * 3).applyMatrix3(vbN[j]).normalize().toArray(nrm, v * 3);
        }
        if (uv && T) {
          uv[v * 2] = T.getX(k);
          uv[v * 2 + 1] = T.getY(k);
        }
        if (DS) {
          si[v * 4] = dsI[DS.a[k * 2]];
          sw[v * 4] = DS.w[k * 2];
          si[v * 4 + 1] = dsI[DS.a[k * 2 + 1]];
          sw[v * 4 + 1] = DS.w[k * 2 + 1];
        } else {
          si[v * 4] = VB ? vbI[VB.of[k]] : bone;
          sw[v * 4] = 1;
        }
        if (kind === 'fur') {
          // (its length × its own share there: the face's short fur, render/furClose.js)
          const fk = FK ? FK.getX(k) : 1;
          A.set([fu.furLen * fk, FP ? FP.getX(k) : fu.part, fu.s, fu.density], v * 4);
          GR.face[v] = fk;
          B.set([fu.axis, fu.off], v * 2);
        } else if (kind === 'feather') {
          A.set([fe.part, fe.span0, fe.spanK, fe.part === 1 || fe.part === 2 ? 1 : 0], v * 4);
        } else if (kind === 'plain') {
          A.set([mat.color.r, mat.color.g, mat.color.b], v * 3);
          B.set([mat.roughness, mat.metalness], v * 2);
          E.set([mat.emissive.r * mat.emissiveIntensity, mat.emissive.g * mat.emissiveIntensity, mat.emissive.b * mat.emissiveIntensity], v * 3);
        }
        box.expandByPoint(_pv.set(P.getX(k), P.getY(k), P.getZ(k)).applyMatrix4(_rel));
        if (GR) {
          GR.rest.set([_pv.x, _pv.y, _pv.z], v * 3);
          if (N) _pn.set(N.getX(k), N.getY(k), N.getZ(k)).applyMatrix3(_nm).normalize(), GR.nrm.set([_pn.x, _pn.y, _pn.z], v * 3);
          GR.part[v] = FP ? FP.getX(k) : fu.part;
          GR.bone[v] = bone;
        }
      }
      // (a part mirrored by its scale: its triangles wound back, as three.js draws it)
      const flip = o.matrixWorld.determinant() < 0;
      if (g.index) {
        const I = g.index.array;
        for (let k = 0; k < g.index.count; k += 3) {
          idx[i0 + k] = I[k] + v0;
          idx[i0 + k + 1] = I[k + (flip ? 2 : 1)] + v0;
          idx[i0 + k + 2] = I[k + (flip ? 1 : 2)] + v0;
        }
        i0 += g.index.count;
      } else {
        for (let k = 0; k < n; k += 3) {
          idx[i0 + k] = v0 + k;
          idx[i0 + k + 1] = v0 + k + (flip ? 2 : 1);
          idx[i0 + k + 2] = v0 + k + (flip ? 1 : 2);
        }
        i0 += n;
      }
      v0 += n;
    });
    const geo = kind === 'fur' ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    if (uv) geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
    geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    let material;
    if (kind === 'fur') {
      geo.setAttribute('aFurA', new THREE.BufferAttribute(A, 4));
      geo.setAttribute('aFurB', new THREE.BufferAttribute(B, 2));
      // (WP-FURCLOSE2: more shells between them close up, the first SHELLS as they were: render/furClose.js shellPlaces)
      geo.setAttribute('aShell', new THREE.InstancedBufferAttribute(shellPlaces(SHELLS), 1));
      geo.instanceCount = SHELLS;
      groomAttributes(geo, nv);
      geo.userData.groomRest = GR;
      material = list[0].material.userData.mergedMaterial?.() ?? furMaterial(list[0].material.userData.fur.coat, 0, 0, {}, true);
    } else if (kind === 'feather') {
      geo.setAttribute('aFeat', new THREE.BufferAttribute(A, 4));
      const fe = list[0].material.userData.feather;
      material = featherMaterial(fe.pl, 0, { L: fe.L }, true);
      for (const w of F.wings ?? []) w.mats = [material];
    } else if (kind === 'plain') {
      geo.setAttribute('color', new THREE.BufferAttribute(A, 3));
      geo.setAttribute('aPlain', new THREE.BufferAttribute(B, 2));
      geo.setAttribute('aEmis', new THREE.BufferAttribute(E, 3));
      material = plainMaterial(list[0].material.side);
    } else material = list[0].material;
    const mesh = new THREE.SkinnedMesh(geo, material);
    // (each part a bone: its own place, nothing to undo; the mesh at the creature's root)
    mesh.bind(skeleton, IDENTITY);
    mesh.castShadow = list.some((o) => o.castShadow);
    if (kind === 'fur' && mesh.castShadow && material.userData.furDepth) furShadow(mesh, material.userData.furDepth());
    mesh.receiveShadow = true;
    mesh.userData.parts = list.length;
    root.add(mesh);
    for (const o of list) o.visible = false; // (a bone now: posed, not drawn)
    if (kind === 'fur') F.shells.push(mesh);
    if (mesh.castShadow) F.casters.push(mesh);
    if (isDetail) F.details.push(mesh);
    F.merged.push(mesh);
    // (WP-ANIMALFIX: the nose leather's own draw, hidden past the close rungs; shared with another part: kept at every rung)
    if (F.nose && list.includes(F.nose)) F.noseMesh = list.length === 1 ? mesh : null;
    if (kind === 'face') F.faceDraws.push(mesh);
    // (WP-ANIMALFACE2: where each close part's vertices went, a bird's membrane reshaped as it blinks: render/creatureFace.js)
    if (kind === 'face') {
      let v = 0;
      for (const o of list) F.faceMerged.set(o, { mesh, v0: v }), (v += o.geometry.attributes.position.count);
    }
  }
  // (WP-ANIMALHEADS: its close face as at the close rung)
  if (F.face) (F.face.on = null), creatureFaceLod(F, 0);
  // (its nose as at the close rung; the leather's draw not its own: the twin never drawn, the leather at every rung as before)
  if (F.noseFar) {
    F.noseOn = null;
    if (F.noseMesh) noseLeatherLod(F, 0);
    else F.noseFar.scale.setScalar(0);
  }
  // (one sphere round it, in its own frame, for every part: as wide again, for a tail curled up or
  // a wing raised, whatever the pose)
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  sphere.radius = sphere.radius * 2 + 0.02;
  for (const m of F.merged) {
    m.boundingSphere = sphere;
    m.geometry.boundingSphere = sphere;
  }
  // (the tongue: as it was, drawn by itself when shown)
  if (F.tongue) F.tongue.traverse((o) => o.isMesh && o.castShadow && F.casters.push(o));
  return F;
}
