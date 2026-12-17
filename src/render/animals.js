import { LIVE } from './quality.js';
import * as THREE from 'three';
import { mat } from './materials.js';
import { SPECIES, COATS } from '../models/animal.js';
import { gaitOf, slither, wingbeat } from '../sim/animals.js';
import { lod as detail } from './lod.js';
import { buildBeast, poseBeast, beastFigure, BEAST_SPECIES } from './beasts.js';
import { buildFittedBeast, fittedEntry } from './fittedBeast.js';
import { GROOM_VERT_DECL, GROOM_FRAG_DECL, groomVertex, GROOM_PROJECT, groomStrandPoint, GROOM_DISCARD, GROOM_COLOUR, GROOM_LIGHT, groomUniforms, groomAttributes, updateCreatureFur, applyCreatureGroom } from './furGroom.js';
import { patchShader } from './shaderPatch.js';
import { groomPresetOf } from '../sim/groomPresets.js';
import { setFurMood } from './furGroom.js';
import { cullStatic, cullDynamic, occludee } from './culling.js';
import { FeatherRenderer, plumageOf, maleOf } from './feathers.js';
import { CREATURE_WX } from './furShade.js';
import { bonesOf, clipFor, sampleClip, applyPose } from '../rig/beastClips.js';

/**
 * Animals drawn (models/animal.js; sim/animals.js w.animals), in fur as the working dog is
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
  };
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.93 });
  m.userData.fur = { coat, furLen, part, s, density, axis, off };
  if (merged) m.userData.furU = U;
  patchShader(m, 'animals:56', (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        merged
          ? '#include <common>\nattribute float aShell;\nattribute vec4 aFurA;\nattribute vec2 aFurB;\nvarying vec4 vFurA;\nvarying vec2 vFurB;\nvarying float vShell;\nvarying vec3 vFP;\nvarying vec3 vFN;\n' + GROOM_VERT_DECL
          : '#include <common>\nattribute float aShell;\nuniform float uFur;\nvarying float vShell;\nvarying vec3 vFP;\nvarying vec3 vFN;',
      )
      .replace('#include <begin_vertex>', `#include <begin_vertex>
${merged ? 'float uFur = aFurA.x;\nvFurA = aFurA;\nvFurB = aFurB;' : ''}
vShell = aShell;
vFP = position;
vFN = normal;
// (the shells out along the normal, drooping a little towards their tips)
${merged ? groomVertex(0.3) : 'transformed += normal * aShell * uFur;\ntransformed.y -= aShell * aShell * uFur * 0.3;'}`)
      .replace('#include <project_vertex>', merged ? GROOM_PROJECT + '\n#include <project_vertex>' : '#include <project_vertex>');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform vec3 uBase, uStripe, uBelly, uMane;
uniform float uPattern;
${merged ? 'varying vec4 vFurA;\nvarying vec2 vFurB;\n' + GROOM_FRAG_DECL : PER_PART}
varying float vShell;
varying vec3 vFP;
varying vec3 vFN;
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
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  ${merged ? 'float uPart = floor(vFurA.y + 0.5), uS = vFurA.z, uDensity = vFurA.w, uAxis = vFurB.x, uOff = vFurB.y;' : ''}
  // the strands: a cell of the surface a strand; past the first shell, only where it is long enough
  ${merged ? groomStrandPoint('uDensity') : 'vec3 gP = vFP;'}
  vec3 q = floor(gP * uDensity);
  float len = fh(q);
  // (strands finer than a pixel: no outer shells, no speckle)
  float fineS = smoothstep(0.35, 1.1, length(fwidth(vFP * uDensity)));
  if (vShell > 0.01 && (len < vShell * 0.92 + 0.06 || vShell > 1.05 - fineS)) discard;
  ${merged ? GROOM_DISCARD : ''}
  vec3 N = normalize(vFN);
  vec3 P = vFP / uS; // (in the body's own units: the pattern the same on a cat and a tiger)
  float along = (uAxis < 0.5 ? P.z : P.y) + uOff;
  vec3 c = uBase;
  float belly = 0.0;
  if (uPart < 0.5) belly = 1.0 - smoothstep(-0.6, -0.15, N.y);
  else if (uPart < 1.5) belly = 0.15;
  else if (uPart > 3.5 && uPart < 4.5) belly = 0.85;
  if (uPart > 4.5 && uPart < 5.5) c = uMane;
  float st = 0.0;
  if (uPattern > 0.5 && uPattern < 1.5) {
    // a tabby: mackerel stripes across the flanks, rings on the legs and the tail
    float u = along * 7.0 + 1.3 * vn(P * 3.0);
    st = smoothstep(0.3, 0.75, sin(u * 3.14159));
    if (uPart < 0.5) st *= smoothstep(-0.45, 0.0, N.y) * 0.85 + 0.15 * smoothstep(0.6, 0.9, N.y);
  } else if (uPattern > 1.5 && uPattern < 2.5) {
    // a tiger: narrow black stripes, forked and broken, none on the white
    float u = along * 9.0 + 1.7 * vn(P * 2.5) + 0.5 * vn(P * 9.0);
    st = smoothstep(0.7, 0.86, abs(sin(u * 3.14159))) * step(0.3, vn(P * vec3(5.0, 1.5, 5.0) + 7.0));
    if (uPart < 0.5) st *= smoothstep(-0.55, -0.15, N.y);
  } else if (uPattern > 2.5) {
    // a leopard: rosettes (a broken ring round a darker middle), plain spots on the legs and the head
    float d = worley(P * (uPart < 0.5 ? 9.0 : 14.0));
    st = uPart < 0.5 ? (smoothstep(0.34, 0.26, d) - smoothstep(0.2, 0.12, d) * 0.6) * step(0.25, vn(P * 30.0)) : smoothstep(0.3, 0.2, d);
  }
  if (uPart > 4.5) st = 0.0;
  c = mix(c, uStripe, clamp(st, 0.0, 1.0));
  c = mix(c, uBelly, belly);
  if (uPart > 5.5) c = uMane;
  // (each strand its own shade; darker at the root)
  c *= (0.82 + 0.3 * fh(q + 3.7)) * (0.55 + 0.45 * vShell + 0.1);
  ${merged ? GROOM_COLOUR : ''}
  diffuseColor.rgb = c;
}${merged ? GROOM_LIGHT.colour : ''}`)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + (merged ? GROOM_LIGHT.light : ''));
  });
  m.customProgramCacheKey = () => (merged ? 'animal-fur-merged-v2' : 'animal-fur-v1');
  return m;
}

/** A part drawn furred: its skin and its shells (one instanced draw). */
function furred(geo, mat, shadow = true) {
  const g = geo.clone();
  g.setAttribute('aShell', new THREE.InstancedBufferAttribute(Float32Array.from({ length: SHELLS }, (_, k) => k / (SHELLS - 1)), 1));
  const m = new THREE.InstancedMesh(g, mat, SHELLS);
  const I = new THREE.Matrix4();
  for (let k = 0; k < SHELLS; k++) m.setMatrixAt(k, I);
  m.castShadow = shadow;
  m.receiveShadow = true;
  // (the shells stand off the part by the hair's length, and droop: render/culling.js)
  cullStatic(m, 1.7 * (mat.userData.fur?.furLen ?? 0.1) + 0.01);
  return m;
}
const ell = (rx, ry, rz, w = 16, h = 10) => new THREE.SphereGeometry(1, w, h).scale(rx, ry, rz);
const limb = (r0, r1, L, n = 8) => new THREE.CylinderGeometry(r0, r1, L, n).translate(0, -L / 2, 0);
const DARK = new THREE.MeshStandardMaterial({ color: 0x0a0807, roughness: 0.35 });
const PINK = new THREE.MeshStandardMaterial({ color: 0xb85a62, roughness: 0.55 });
const eyeMat = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.15, emissive: c, emissiveIntensity: 0.15 });

/**
 * A cat (a house cat, a tiger, a leopard, a lion): in units of its shoulder height s. The body
 * low-slung and long, the head round, the ears small and rounded (a house cat's bigger, pointed),
 * the tail long in six pieces, the paws broad.
 */
function buildFeline(sp, coatName, size) {
  const S = SPECIES[sp];
  const coat = COATS[coatName] ?? COATS[S.coats[0]];
  const s = S.shoulder * size;
  const house = sp === 'cat';
  const dens = house ? 900 : 300;
  const fur = S.fur;
  const mk = (part, len, o = {}) => furMaterial(coat, len, part, { s, density: dens, ...o });
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  body.position.y = 0.66 * s;
  const trunkM = (z) => mk(0, fur, { off: z });
  const chest = furred(ell(0.17 * s, 0.21 * s, 0.26 * s), trunkM(0.42));
  chest.position.set(0, 0.0, 0.42 * s);
  const loin = furred(ell(0.145 * s, 0.17 * s, 0.42 * s), trunkM(0));
  loin.position.set(0, 0.02 * s, 0);
  const rump = furred(ell(0.16 * s, 0.19 * s, 0.24 * s), trunkM(-0.42));
  rump.position.set(0, 0.02 * s, -0.42 * s);
  body.add(chest, loin, rump);
  // the neck and the head
  const neck = new THREE.Group();
  neck.position.set(0, 0.08 * s, 0.6 * s);
  neck.rotation.x = -0.45;
  body.add(neck);
  const neckM = furred(ell(0.115 * s, 0.13 * s, 0.17 * s), mk(0, fur, { off: 0.7 }));
  neckM.position.z = 0.08 * s;
  neck.add(neckM);
  if (sp === 'lion') {
    const mane = furred(ell(0.27 * s, 0.3 * s, 0.24 * s, 18, 12), mk(5, 0.09));
    mane.position.set(0, 0.04 * s, 0.14 * s);
    neck.add(mane);
  }
  const head = new THREE.Group();
  head.position.z = 0.24 * s;
  neck.add(head);
  const face = new THREE.Group(); // (level when the neck is at rest)
  face.rotation.x = 0.45;
  head.add(face);
  const hs = house ? 1.25 : 1; // (a house cat's head big for its body)
  const skull = furred(ell(0.13 * s * hs, 0.12 * s * hs, 0.13 * s * hs), mk(2, fur * 0.6, { axis: 1 }));
  face.add(skull);
  const muzzle = furred(ell(0.075 * s * hs, 0.058 * s * hs, 0.07 * s * hs), mk(4, fur * 0.4));
  muzzle.position.set(0, -0.04 * s * hs, 0.1 * s * hs);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.018 * s * hs, 8, 6), house ? PINK : DARK);
  nose.position.set(0, -0.015 * s * hs, 0.165 * s * hs);
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.075 * s * hs, 0.06 * s * hs);
  const jawM = furred(ell(0.05 * s * hs, 0.022 * s * hs, 0.07 * s * hs).translate(0, 0, 0.045 * s * hs), mk(4, fur * 0.3));
  const tongue = new THREE.Mesh(new THREE.BoxGeometry(0.035 * s * hs, 0.006 * s * hs, 0.08 * s * hs), PINK);
  tongue.position.set(0, 0.01 * s * hs, 0.08 * s * hs);
  tongue.visible = false;
  jaw.add(jawM, tongue);
  face.add(muzzle, nose, jaw);
  const eyeC = house ? (coatName === 'black' ? 0xd8b020 : coatName === 'white' ? 0x5aa0d8 : 0x9ab832) : 0xd89a28;
  const em = eyeMat(eyeC);
  const catEars = [], eyes = [], pupils = [];
  for (const x of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.02 * s * hs, 8, 6), em);
    eye.position.set(x * 0.055 * s * hs, 0.025 * s * hs, 0.105 * s * hs);
    const pupil = new THREE.Mesh(new THREE.BoxGeometry(0.005 * s * hs, 0.03 * s * hs, 0.005 * s * hs), DARK);
    pupil.position.set(x * 0.058 * s * hs, 0.025 * s * hs, 0.123 * s * hs);
    face.add(eye, pupil);
    eyes.push(eye);
    pupils.push(pupil);
    const er = (house ? 0.055 : 0.04) * s * hs, eh = (house ? 0.085 : 0.05) * s * hs;
    // (pivoting at its base: turned, pricked, flattened by the mood)
    const ear = furred(new THREE.ConeGeometry(er, eh, 8).scale(1, 1, 0.45).translate(0, eh / 2, 0), mk(2, fur * 0.4, { axis: 1 }));
    ear.position.set(x * 0.075 * s * hs, 0.11 * s * hs - eh / 2, -0.02 * s * hs);
    ear.rotation.z = -x * 0.35;
    face.add(ear);
    catEars.push({ m: ear, x, rz: -x * 0.35 });
  }
  // the tail: six pieces from the croup, ringed (a tabby's, a tiger's)
  const tail = [];
  let par = body;
  let at = new THREE.Vector3(0, 0.08 * s, -0.62 * s);
  const TL = 0.16 * s;
  for (let k = 0; k < 6; k++) {
    const seg = new THREE.Group();
    seg.position.copy(at);
    par.add(seg);
    const r = 0.035 * s * (1 - k * 0.1);
    const m = furred(limb(r * 0.85, r, TL, 8), mk(3, fur * (sp === 'lion' && k === 5 ? 3 : 1), { axis: 1, off: -k * 0.16 }), false);
    seg.add(m);
    tail.push(seg);
    par = seg;
    at = new THREE.Vector3(0, -TL, 0);
  }
  // the legs: shoulder / hip, elbow / hock, paw
  const legs = {};
  for (const [id, x, z, front] of [['LF', 0.11, 0.42, true], ['RF', -0.11, 0.42, true], ['LH', 0.1, -0.44, false], ['RH', -0.1, -0.44, false]]) {
    const top = new THREE.Group();
    top.position.set(x * s, -0.02 * s, z * s);
    body.add(top);
    const L1 = 0.32 * s, L2 = 0.3 * s;
    const up = furred(limb(0.055 * s, (front ? 0.075 : 0.09) * s, L1, 10), mk(1, fur * 0.7, { axis: 1 }));
    top.add(up);
    const low = new THREE.Group();
    low.position.y = -L1;
    top.add(low);
    low.add(furred(limb(0.04 * s, 0.05 * s, L2, 8), mk(1, fur * 0.6, { axis: 1, off: -0.32 })));
    const paw = furred(ell(0.055 * s, 0.03 * s, 0.07 * s).translate(0, 0.0, 0.02 * s), mk(1, fur * 0.5));
    paw.position.y = -L2;
    low.add(paw);
    legs[id] = { top, low, front, L1, L2 };
  }
  const trunk = { chest, loin, rump, y: [chest.position.y, loin.position.y, rump.position.y] };
  return { kind: 'feline', root, body, neck, head, jaw, tongue, tail, legs, catEars, eyes, pupils, trunk, s, phase: 0, rest: { bodyY: 0.66 * s, neck: -0.45 } };
}

/**
 * A squirrel or a rabbit (in metres × its size): a small round body over big hind legs; a
 * squirrel's bushy tail curling up over its back and its tufted ears, a rabbit's long ears and
 * its white scut.
 */
function buildSmall(sp, coatName, size) {
  const S = SPECIES[sp];
  const coat = COATS[coatName] ?? COATS[S.coats[0]];
  const rab = sp === 'rabbit';
  const s = size;
  const fur = S.fur;
  const mk = (part, len, o = {}) => furMaterial(coat, len, part, { s: 0.25 * s, density: 1400, ...o });
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const bodyY = (rab ? 0.135 : 0.088) * s;
  body.position.y = bodyY;
  const fore = furred(ell((rab ? 0.065 : 0.04) * s, (rab ? 0.07 : 0.042) * s, (rab ? 0.08 : 0.055) * s, 12, 8), mk(0, fur));
  fore.position.set(0, 0.0, (rab ? 0.06 : 0.04) * s);
  const hind = furred(ell((rab ? 0.085 : 0.05) * s, (rab ? 0.09 : 0.052) * s, (rab ? 0.1 : 0.065) * s, 12, 8), mk(0, fur));
  hind.position.set(0, 0.01 * s, (rab ? -0.06 : -0.04) * s);
  body.add(fore, hind);
  const neck = new THREE.Group();
  neck.position.set(0, (rab ? 0.05 : 0.03) * s, (rab ? 0.12 : 0.08) * s);
  neck.rotation.x = -0.35;
  body.add(neck);
  const head = new THREE.Group();
  head.position.z = (rab ? 0.03 : 0.02) * s;
  neck.add(head);
  const face = new THREE.Group();
  face.rotation.x = 0.35;
  head.add(face);
  const skull = furred(ell((rab ? 0.045 : 0.03) * s, (rab ? 0.045 : 0.03) * s, (rab ? 0.06 : 0.038) * s, 12, 8), mk(2, fur * 0.6));
  skull.position.z = (rab ? 0.03 : 0.02) * s;
  face.add(skull);
  const muzzle = furred(ell((rab ? 0.028 : 0.018) * s, (rab ? 0.025 : 0.016) * s, (rab ? 0.03 : 0.02) * s, 10, 6), mk(4, fur * 0.4));
  muzzle.position.set(0, -0.01 * s, (rab ? 0.075 : 0.05) * s);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.006 * s, 6, 4), rab ? PINK : DARK);
  nose.position.set(0, -0.004 * s, (rab ? 0.104 : 0.07) * s);
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.022 * s, (rab ? 0.075 : 0.05) * s);
  face.add(muzzle, nose, jaw);
  const em = eyeMat(rab ? 0x1a0e08 : 0x0a0606);
  const ears = [];
  for (const x of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry((rab ? 0.012 : 0.008) * s, 8, 6), em);
    eye.position.set(x * (rab ? 0.036 : 0.024) * s, 0.012 * s, (rab ? 0.05 : 0.035) * s);
    face.add(eye);
    const ear = new THREE.Group();
    ear.position.set(x * (rab ? 0.02 : 0.016) * s, (rab ? 0.035 : 0.024) * s, (rab ? 0.02 : 0.012) * s);
    ear.rotation.z = -x * 0.15;
    face.add(ear);
    const EL = (rab ? 0.11 : 0.025) * s;
    ear.add(furred(new THREE.SphereGeometry(1, 8, 6).scale((rab ? 0.02 : 0.009) * s, EL / 2, (rab ? 0.007 : 0.005) * s).translate(0, EL / 2, 0), mk(2, fur * 0.3), false));
    if (!rab && coatName === 'red') {
      // (a red squirrel's ear tufts)
      const tuft = furred(new THREE.ConeGeometry(0.004 * s, 0.02 * s, 5).translate(0, EL + 0.008 * s, 0), mk(3, 0.008), false);
      ear.add(tuft);
    }
    ears.push(ear);
  }
  // the tail: a squirrel's bushy one, six pieces curling up over its back; a rabbit's scut
  const tail = [];
  if (rab) {
    const seg = new THREE.Group();
    seg.position.set(0, 0.05 * s, -0.15 * s);
    seg.rotation.x = 2.2;
    body.add(seg);
    seg.add(furred(ell(0.022 * s, 0.025 * s, 0.022 * s, 8, 6), mk(6, 0.015), false));
    tail.push(seg);
  } else {
    let par = body;
    let at = new THREE.Vector3(0, 0.02 * s, -0.095 * s);
    const TL = 0.035 * s;
    for (let k = 0; k < 6; k++) {
      const seg = new THREE.Group();
      seg.position.copy(at);
      par.add(seg);
      seg.add(furred(limb(0.012 * s, 0.014 * s, TL, 6), mk(3, 0.035 * s), false));
      tail.push(seg);
      par = seg;
      at = new THREE.Vector3(0, -TL, 0);
    }
  }
  // the legs: the fore short, the hind long and folded (a rabbit's long hind feet)
  const legs = {};
  for (const [id, x, z, front] of [['LF', 0.025, 0.07, true], ['RF', -0.025, 0.07, true], ['LH', 0.04, -0.06, false], ['RH', -0.04, -0.06, false]]) {
    const k = rab ? 1.5 : 1;
    const top = new THREE.Group();
    top.position.set(x * s * k, -0.01 * s, z * s * k);
    body.add(top);
    const L1 = (front ? 0.045 : 0.05) * s * k, L2 = (front ? 0.03 : 0.04) * s * k;
    top.add(furred(limb(0.008 * s * k, (front ? 0.012 : 0.025) * s * k, L1, 6), mk(1, fur * 0.6), false));
    const low = new THREE.Group();
    low.position.y = -L1;
    top.add(low);
    low.add(furred(limb(0.006 * s * k, 0.008 * s * k, L2, 6), mk(1, fur * 0.5), false));
    const foot = furred(ell(0.008 * s * k, 0.005 * s * k, (front ? 0.012 : rab ? 0.035 : 0.02) * s * k, 6, 4).translate(0, 0, (front ? 0.004 : 0.012) * s * k), mk(1, fur * 0.4), false);
    foot.position.y = -L2;
    low.add(foot);
    legs[id] = { top, low, front, L1, L2 };
  }
  // (at rest the hind legs folded under it)
  const rest = { bodyY, neck: -0.35, hindTop: rab ? -0.9 : -0.7, hindLow: rab ? 1.6 : 1.3 };
  return { kind: sp, root, body, neck, head, jaw, tongue: null, tail, ears, legs, s, phase: 0, rest };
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
  const E = S.kind === 'ungulate' ? fittedEntry(a) : null;
  if (E) return buildFittedBeast(E, species, size, a);
  // (the hoofed and the fox: skinned bodies, render/beasts.js)
  if (S.kind === 'ungulate' || S.kind === 'fox') return buildBeast(species, coat, size, a);
  if (S.kind === 'mouse') return buildMouse(coat, size);
  if (S.kind === 'snake') return buildSnake(species, coat, size);
  if (S.kind === 'bird') return buildBird(species, coat, size, a);
  return S.kind === 'feline' ? buildFeline(SPECIES[species] ? species : 'cat', coat, size) : buildSmall(species, coat, size);
}
/** Beyond how far (m) from the camera each kind is not drawn at all (× the square root of its size). */
const HIDE_AT = { feline: 110, squirrel: 60, rabbit: 70, mouse: 30, snake: 40, bird: 140, ungulate: 240, fox: 110 };

// the legs' phase offsets per gait (of the stride: 0..1)
const OFFSETS = {
  walk: { LH: 0, LF: 0.25, RH: 0.5, RF: 0.75 },
  trot: { LF: 0, RH: 0, RF: 0.5, LH: 0.5 },
  run: { LH: 0, RH: 0.08, LF: 0.5, RF: 0.58 },
  bound: { LH: 0, RH: 0.03, LF: 0.5, RF: 0.55 },
  hop: { LH: 0, RH: 0, LF: 0.5, RF: 0.55 },
};
const STRIDE = { walk: 0.9, trot: 1.3, run: 2.6, bound: 2.4, hop: 2.2, scurry: 1.6 };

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

/** The legs swung by the gait's phase (amp the swing; lift the fold of the lower leg on the way forward). */
function swingLegs(F, gait, amp, sm = 1) {
  const O = OFFSETS[gait] ?? OFFSETS.walk;
  for (const [id, L] of Object.entries(F.legs)) {
    const ph = TAU * ((F.phase + O[id]) % 1);
    const base = L.front || F.rest.hindTop == null ? 0 : F.rest.hindTop * sm;
    const lowBase = L.front || F.rest.hindLow == null ? 0 : F.rest.hindLow * sm;
    L.top.rotation.x = base + amp * Math.sin(ph) * (L.front ? 1 : 0.9);
    const lift = Math.max(0, Math.cos(ph));
    L.low.rotation.x = lowBase + (L.front ? -0.9 : 0.9) * lift * amp;
  }
}

/** Pose figure F for animal a (its anim, speed, pitch) at time t (dt since the last). */
export function poseAnimal(F, a, t, dt) {
  poseAnimalBy(F, a, t, dt);
  // (a clip of its own by keys for this act, made in the Rig: it plays in place of the built-in move; rig/beastClips.js)
  const K = F.clipKey && a.anim ? clipFor(F.clipKey, a.anim) : null;
  if (K) applyPose(F, sampleClip(K, t), null);
}
function poseAnimalBy(F, a, t, dt) {
  if (F.beast) return poseBeast(F, a, t, dt);
  if (F.kind === 'snake') return poseSnake(F, a, t, dt);
  if (F.kind === 'bird') return poseBird(F, a, t, dt);
  const v = a.speed ?? 0;
  const gait = gaitOf(a.species, v);
  const anim = a.anim ?? 'stand';
  if (gait !== 'stand') F.phase = (F.phase + (v * dt) / (STRIDE[gait] * (F.strideScale ?? Math.max(0.05, F.kind === 'feline' ? F.s : 0.25 * F.s)))) % 1;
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
    for (const p of pupils) p.scale.set(1, a.asleep ? 0.01 : 1, 1);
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
  const wide = L.face ? 1 + 3.5 * Math.max(M.fear, M.alert * 0.4) : 1;
  for (const p of pupils) p.scale.set(wide, a.asleep ? 0.01 : 1, 1);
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
    const amp = gait === 'walk' ? 0.38 : gait === 'trot' ? 0.55 : 0.95;
    swingLegs(F, gait, amp);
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
    swingLegs(F, gait === 'bound' ? 'bound' : 'walk', gait === 'bound' ? 0.9 : 0.45, 0.6);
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
    swingLegs(F, gait === 'run' ? 'bound' : 'hop', gait === 'run' ? 1.0 : 0.6, 0.5);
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

/**
 * A mouse (in metres × its size): a small pear of a body in fur, a pointed head with big round
 * ears, black bead eyes, a pink nose, a long bare tail in pieces, four short legs.
 */
function buildMouse(coatName, size) {
  const coat = COATS[coatName] ?? COATS.houseMouse;
  const s = size;
  const mk = (part, len, o = {}) => furMaterial(coat, len, part, { s: 0.08 * s, density: 3000, ...o });
  const bare = new THREE.MeshStandardMaterial({ color: new THREE.Color(...(coat.tail ?? coat.belly)), roughness: 0.6 });
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const bodyY = 0.02 * s;
  body.position.y = bodyY;
  const trunk = furred(ell(0.017 * s, 0.016 * s, 0.035 * s, 12, 8).translate(0, 0, -0.005 * s), mk(0, 0.003), false);
  body.add(trunk);
  const neck = new THREE.Group();
  neck.position.set(0, 0.006 * s, 0.026 * s);
  neck.rotation.x = -0.1;
  body.add(neck);
  const head = new THREE.Group();
  neck.add(head);
  const face = new THREE.Group();
  head.add(face);
  const skull = furred(new THREE.ConeGeometry(0.012 * s, 0.03 * s, 10).rotateX(Math.PI / 2).translate(0, 0, 0.012 * s), mk(2, 0.002), false);
  face.add(skull);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.0022 * s, 6, 4), PINK);
  nose.position.set(0, 0, 0.028 * s);
  face.add(nose);
  const jaw = new THREE.Group();
  face.add(jaw);
  const em = eyeMat(0x050404);
  const ears = [];
  for (const x of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.0028 * s, 6, 4), em);
    eye.position.set(x * 0.0075 * s, 0.004 * s, 0.012 * s);
    face.add(eye);
    const ear = new THREE.Group();
    ear.position.set(x * 0.008 * s, 0.009 * s, 0.002 * s);
    ear.rotation.z = -x * 0.5;
    face.add(ear);
    ear.add(new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6).scale(0.0085 * s, 0.0085 * s, 0.0015 * s).translate(0, 0.007 * s, 0), bare));
    ears.push(ear);
  }
  // the tail: long, thin, bare, in eight pieces from the rump
  const tail = [];
  let par = body;
  let at = new THREE.Vector3(0, -0.004 * s, -0.038 * s);
  const TL = 0.0105 * s;
  for (let k = 0; k < 8; k++) {
    const seg = new THREE.Group();
    seg.position.copy(at);
    par.add(seg);
    seg.add(new THREE.Mesh(limb(0.0018 * s * (1 - k * 0.09), 0.002 * s * (1 - k * 0.09), TL, 5), bare));
    tail.push(seg);
    par = seg;
    at = new THREE.Vector3(0, -TL, 0);
  }
  const legs = {};
  for (const [id, x, z, front] of [['LF', 0.009, 0.018, true], ['RF', -0.009, 0.018, true], ['LH', 0.011, -0.022, false], ['RH', -0.011, -0.022, false]]) {
    const top = new THREE.Group();
    top.position.set(x * s, -0.008 * s, z * s);
    body.add(top);
    const L1 = 0.007 * s, L2 = 0.006 * s;
    top.add(new THREE.Mesh(limb(0.003 * s, front ? 0.0035 * s : 0.005 * s, L1, 5), new THREE.MeshStandardMaterial({ color: new THREE.Color(...coat.base), roughness: 0.9 })));
    const low = new THREE.Group();
    low.position.y = -L1;
    top.add(low);
    low.add(new THREE.Mesh(limb(0.0015 * s, 0.0015 * s, L2, 4), bare));
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.003 * s, 0.001 * s, front ? 0.004 * s : 0.008 * s).translate(0, 0, 0.002 * s), bare);
    foot.position.y = -L2;
    low.add(foot);
    legs[id] = { top, low, front, L1, L2 };
  }
  return { kind: 'mouse', root, body, neck, head, jaw, tongue: null, tail, ears, legs, s, phase: 0, strideScale: 0.035 * s, rest: { bodyY, neck: -0.1 } };
}

function poseMouse(F, a, anim, gait, t) {
  const { body, neck, head, tail, legs, ears, s } = F;
  const moving = gait !== 'stand';
  // the tail: out behind, a little curved, lying on the ground at rest
  tail[0].rotation.x = 1.35;
  for (let k = 1; k < tail.length; k++) tail[k].rotation.set(0.04, 0, 0.12 * Math.sin(t * 2 + k * 0.7 + (a.seed ?? 0) * 5));
  if (moving) {
    swingLegs(F, gait === 'run' ? 'bound' : 'trot', gait === 'walk' ? 0.5 : 0.8);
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

/**
 * A snake: a smooth tube of rings along its spine (its geometry rebuilt each frame from where its
 * body lies: poseSnake), its head flattened, the tail tapering to a point; eyes, a forked tongue.
 */
function buildSnake(sp, coatName, size) {
  const S = SPECIES[sp];
  const coat = COATS[coatName] ?? COATS[S.coats[0]];
  const L = S.length * size, R = S.radius * size;
  const nV = SNAKE_RINGS * (SNAKE_SIDES + 1);
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(nV * 3), nor = new Float32Array(nV * 3), uv = new Float32Array(nV * 2);
  const idx = [];
  // (the rings closer together near the head)
  const ringS = Array.from({ length: SNAKE_RINGS }, (_, i) => L * (i / (SNAKE_RINGS - 1)) ** 1.25);
  for (let i = 0; i < SNAKE_RINGS; i++)
    for (let j = 0; j <= SNAKE_SIDES; j++) {
      const k = i * (SNAKE_SIDES + 1) + j;
      uv[k * 2] = ringS[i] / L;
      uv[k * 2 + 1] = j / SNAKE_SIDES;
      if (i < SNAKE_RINGS - 1 && j < SNAKE_SIDES) {
        const a = k, b = k + SNAKE_SIDES + 1;
        idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const mesh = new THREE.Mesh(geo, snakeMaterial(coat, L, R));
  cullDynamic(mesh, { pad: 0.02 }); // (its rings written every frame: the sphere round them)
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  // the radius along it: a rounded snout, the head (a viper's broad and flat), the neck, the body, the tail to a point
  const viper = !!S.venom;
  const radius = ringS.map((s) => {
    const u = s / L;
    if (u < 0.012) return R * (0.35 + 0.45 * Math.sqrt(u / 0.012));
    if (u < 0.045) return R * (viper ? 1.05 : 0.9);
    if (u < 0.065) return R * (viper ? 0.68 + 7 * (u - 0.045) : 0.8);
    if (u < 0.3) return R * (0.82 + 0.18 * (u - 0.065) / 0.235);
    const t0 = viper ? 0.82 : 0.72;
    if (u < t0) return R;
    return R * Math.max(0.02, 1 - ((u - t0) / (1 - t0)) ** 1.15);
  });
  const root = new THREE.Group();
  root.add(mesh);
  const em = eyeMat(viper ? 0x5a1a08 : 0x1a1208);
  const eyes = [0, 1].map(() => {
    const e = new THREE.Mesh(new THREE.SphereGeometry(R * 0.2, 8, 6), em);
    root.add(e);
    return e;
  });
  const tongueM = new THREE.MeshStandardMaterial({ color: viper ? 0x1a0a0a : 0x2a0c10, roughness: 0.5 });
  const tongue = new THREE.Group();
  for (const x of [-1, 1]) {
    const f = new THREE.Mesh(new THREE.BoxGeometry(R * 0.12, R * 0.08, R * 1.4).translate(0, 0, R * 0.7), tongueM);
    f.position.z = R * 1.3;
    f.rotation.y = x * 0.35;
    tongue.add(f);
  }
  tongue.add(new THREE.Mesh(new THREE.BoxGeometry(R * 0.16, R * 0.1, R * 1.4).translate(0, 0, R * 0.7), tongueM));
  root.add(tongue);
  return { kind: 'snake', species: sp, root, mesh, eyes, tongue, L, R, ringS, radius, trail: null, coilK: 0, riseK: 0, amp: 0, world: true };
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
  // the rings round the spine
  const P = F.mesh.geometry.attributes.position.array, N = F.mesh.geometry.attributes.normal.array;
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
    const r = radius[i];
    for (let j = 0; j <= SNAKE_SIDES; j++) {
      const th = (j / SNAKE_SIDES) * TAU;
      const cs = Math.cos(th), sn = Math.sin(th);
      // (flat below, its head flattened)
      const hy = i < n * 0.12 ? 0.7 : 0.88;
      const vy = sn < 0 ? sn * 0.62 : sn * hy;
      const k3 = (i * (SNAKE_SIDES + 1) + j) * 3;
      P[k3] = C[i][0] + r * (cs * sx + vy * ux);
      P[k3 + 1] = C[i][1] + r * vy * uy;
      P[k3 + 2] = C[i][2] + r * (cs * sz + vy * uz);
      const nx = cs * sx + sn * ux, ny = sn * uy, nz = cs * sz + sn * uz;
      const nl = Math.hypot(nx, ny, nz) || 1;
      N[k3] = nx / nl;
      N[k3 + 1] = ny / nl;
      N[k3 + 2] = nz / nl;
    }
  }
  F.mesh.geometry.attributes.position.needsUpdate = true;
  F.mesh.geometry.attributes.normal.needsUpdate = true;
  // the eyes on its head, the tongue out of its snout, flicking
  const hd = C[Math.round(n * 0.03)];
  const hl = Math.hypot(hx, hz) || 1;
  const fx = hx / hl, fz = hz / hl;
  F.eyes.forEach((e, j) => {
    const sgn = j ? 1 : -1;
    e.position.set(hd[0] + fz * R * 0.75 * sgn + fx * R * 0.2, hd[1] + R * 0.35, hd[2] - fx * R * 0.75 * sgn + fz * R * 0.2);
  });
  const tip = C[0];
  F.tongue.visible = !!a.tongue && Math.sin(t * 20) > -0.2;
  F.tongue.position.set(tip[0], tip[1] - R * 0.1, tip[2]);
  F.tongue.rotation.set(0.15 * Math.sin(t * 31), Math.atan2(fx, fz), 0, 'YXZ');
  F.tongue.scale.setScalar(0.6 + 0.4 * Math.abs(Math.sin(t * 20)));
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
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: pl.pattern === 10 ? 0.5 : 0.85, side: merged || (part >= 1 && part <= 3) ? THREE.DoubleSide : THREE.FrontSide });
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
    if (v > covert && v > 1.0 - notch * (2.0 * f - 1.0) * (2.0 * f - 1.0)) discard;
    // (its flight feathers drawn as cards close up: render/feathers.js)
    if (uFx.x > 0.5 && v > covert + 0.04) discard;
    if (v < covert) {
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
    } else {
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
    else c = mix(top ? uBase * 1.15 : uMane, uStripe, step(0.62, fract(vFU.y * 9.0)) * 0.6);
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
    } else {
      c = mix(uBase, uBelly, under);
      if (under > 0.3) c = mix(c, uStripe, 0.5 * step(0.6, fract(P.x * 50.0 + fh2(floor(P.zz * 30.0)) )) * smoothstep(0.0, 0.2, P.z + 0.1));
      c = mix(c, uMane, smoothstep(0.03, 0.0, abs(P.z - 0.1)) * under);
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

/**
 * A bird (in metres): its body an egg of feathers, the head with its beak and eyes, the tail a fan,
 * the wings each an arm and a hand (two panels in a chain from the shoulder: they beat, glide, fold
 * along its back), two legs with their toes.
 */
function buildBird(sp, coatName, size, a = null) {
  const S = SPECIES[sp];
  coatName = COATS[coatName] ? coatName : S.coats[0];
  // (its plumage by its sex and the season: render/feathers.js plumageOf; a cock's fork its sickles)
  const plumage = plumageOf(sp, coatName, COATS[coatName], { male: maleOf(a), winter: a?.winter ?? CREATURE_WX.value.z });
  const pl = plumage;
  const B0 = BUILDS[sp] ?? BUILDS.crow;
  const B = plumage.feathers.streamers && B0.fork !== undefined ? { ...B0, fork: B0.fork * plumage.feathers.streamers } : plumage.feathers.streamers ? { ...B0, fork: plumage.feathers.streamers } : B0;
  const L = S.length * size;
  const half = (S.span * size) / 2 - 0.08 * L;
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const bodyY = B.legs * L + 0.08 * L;
  body.position.y = bodyY;
  const bodyGeo = ell(0.11 * L, 0.105 * L, 0.27 * L, 16, 12);
  {
    // (an egg: fuller in front, the rump drawn in)
    const P = bodyGeo.attributes.position;
    for (let i = 0; i < P.count; i++) {
      const z = P.getZ(i) / (0.27 * L);
      const k = z < 0 ? 1 + 0.35 * z : 1 + 0.05 * z;
      P.setX(i, P.getX(i) * k);
      P.setY(i, P.getY(i) * k);
    }
    bodyGeo.computeVertexNormals();
  }
  const bodyM = new THREE.Mesh(bodyGeo, featherMaterial(pl, 0, { L }));
  body.add(bodyM);
  // the neck and head
  const neck = new THREE.Group();
  neck.position.set(0, 0.06 * L, 0.2 * L);
  body.add(neck);
  const head = new THREE.Group();
  head.position.set(0, 0.05 * L, 0.05 * L);
  neck.add(head);
  const hr = B.head * L;
  head.add(new THREE.Mesh(ell(hr * 0.95, hr, hr * 1.15, 12, 10), featherMaterial(pl, 4, { L })));
  const beakM = new THREE.MeshStandardMaterial({ color: new THREE.Color(...pl.beak), roughness: 0.4 });
  const beak = new THREE.Mesh(new THREE.ConeGeometry(B.beakR * L, B.beak * L, 8).rotateX(Math.PI / 2).translate(0, 0, (B.beak * L) / 2 + hr * 0.85), beakM);
  beak.scale.y = 0.8;
  if (B.hook) {
    // (a hooked tip: a buzzard's, a gull's)
    const hook = new THREE.Mesh(new THREE.ConeGeometry(B.beakR * L * 0.3, B.beak * L * 0.22, 6).translate(0, -(B.beak * L * 0.35) / 2, 0), beakM);
    hook.position.set(0, -B.beakR * L * 0.2, hr * 0.85 + B.beak * L * 0.95);
    hook.rotation.x = -0.3 * B.hook;
    head.add(hook);
    if (sp === 'gull') {
      const spot = new THREE.Mesh(new THREE.SphereGeometry(B.beakR * L * 0.45, 6, 4), new THREE.MeshStandardMaterial({ color: 0xc02818, roughness: 0.5 }));
      spot.position.set(0, -B.beakR * L * 0.55, hr * 0.85 + B.beak * L * 0.75);
      head.add(spot);
    }
  }
  head.add(beak);
  // (poultry: a comb on the crown and wattles under the beak, a cock's bigger)
  if (B.comb) {
    const red = mat('organic', { color: 0x9a1208, rough: 0.55, vary: 0 });
    const big = plumage.male ? 1.6 : 0.8;
    for (let k = 0; k < 5; k++) {
      const c = new THREE.Mesh(new THREE.SphereGeometry(hr * 0.22 * big, 6, 5).scale(0.45, 1.1, 0.8), red);
      c.position.set(0, hr * (0.85 + 0.1 * big * Math.sin((k / 4) * Math.PI)), hr * (0.55 - 0.28 * k));
      head.add(c);
    }
    for (const x of [-1, 1]) {
      const wt = new THREE.Mesh(new THREE.SphereGeometry(hr * 0.18 * big, 6, 5).scale(0.5, 1.4, 0.8), red);
      wt.position.set(x * hr * 0.12, -hr * 0.55, hr * 1.05);
      head.add(wt);
    }
  }
  const details = []; // (the small parts: not drawn farther off)
  const em = eyeMat(new THREE.Color(...pl.eye));
  for (const x of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(hr * 0.2, 8, 6), em);
    eye.position.set(x * hr * 0.78, hr * 0.25, hr * 0.45);
    head.add(eye);
    details.push(eye);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(hr * 0.11, 6, 4), DARK);
    pupil.position.set(x * hr * 0.9, hr * 0.27, hr * 0.5);
    head.add(pupil);
    details.push(pupil);
  }
  // the tail: a fan from the rump (spread wide landing and soaring)
  const tail = new THREE.Group();
  tail.position.set(0, 0.03 * L, -0.22 * L);
  body.add(tail);
  const TL = B.tail * L, TW = B.tailW * L;
  const tailGeo = wingPanel(TL, (u) => 0, (u) => 0, -1, 4, 2); // (wound for its top to face up once laid out as a fan)
  {
    // (as a fan: across it from one side to the other, out along it)
    const P = tailGeo.attributes.position, UV = tailGeo.attributes.uv;
    for (let i = 0; i < P.count; i++) {
      const along = UV.getX(i), across = UV.getY(i);
      const w = TW * (0.35 + 0.65 * along);
      P.setXYZ(i, (across - 0.5) * w, 0, -along * TL);
      UV.setXY(i, across, along);
    }
    tailGeo.computeVertexNormals();
  }
  const tailM = new THREE.Mesh(tailGeo, featherMaterial(pl, 3, { L }));
  tail.add(tailM);
  // the wings: from the shoulder an arm (its chord broad), the hand (to its tip)
  const wings = [];
  const aLen = half * 0.42, hLen = half * 0.58;
  for (const sgn of [1, -1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(sgn * 0.085 * L, 0.055 * L, 0.1 * L);
    shoulder.rotation.order = 'YXZ';
    body.add(shoulder);
    const armC = B.arm * L, handC = B.hand * L;
    const armGeo = wingPanel(aLen, (u) => 0.05 * L * (1 - u * 0.3), (u) => -armC * (1 - 0.1 * u), sgn, 8, 4, 0.02 * L);
    const armMat = featherMaterial(pl, 1, { L, span0: 0, spanK: 0.42 });
    const arm = new THREE.Mesh(armGeo, armMat);
    shoulder.add(arm);
    const hand = new THREE.Group();
    hand.position.x = sgn * aLen;
    hand.rotation.order = 'YXZ';
    shoulder.add(hand);
    const tip = B.tipK;
    const handGeo = wingPanel(hLen, (u) => 0.035 * L * (1 - u) - u * u * handC * 0.25 * tip, (u) => -handC * (1 - 0.1 * u) * (1 - tip * u ** 2.2) - u * u * handC * 0.25 * tip, sgn, 10, 4, 0.012 * L);
    const handMat = featherMaterial(pl, 2, { L, span0: 0.42, spanK: 0.58 });
    const handM = new THREE.Mesh(handGeo, handMat);
    hand.add(handM);
    wings.push({ sgn, shoulder, arm, hand, handM, mats: [armMat, handMat], aLen });
  }
  // the legs: the shank, the toes
  const legM = new THREE.MeshStandardMaterial({ color: new THREE.Color(...pl.legs), roughness: 0.6 });
  const legs = [];
  const LL = B.legs * L;
  for (const x of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(x * 0.035 * L, -0.08 * L, 0.02 * L);
    body.add(hip);
    hip.add(new THREE.Mesh(limb(0.012 * L, 0.009 * L, LL, 5), legM));
    const foot = new THREE.Group();
    foot.position.y = -LL;
    hip.add(foot);
    for (const ang of [-0.45, 0, 0.45, Math.PI]) {
      const toe = new THREE.Mesh(new THREE.BoxGeometry(0.008 * L, 0.006 * L, 0.09 * L).translate(0, 0, 0.045 * L), legM);
      toe.rotation.y = ang;
      foot.add(toe);
      details.push(toe);
    }
    legs.push({ hip, foot });
  }
  return { kind: 'bird', species: sp, coat: coatName, pl: COATS[coatName], plumage, half, bodyM, root, body, neck, head, tail, tailM, wings, legs, details, L, B, phase: 0, rest: { bodyY } };
}

/** Pose a bird: on the ground (standing, walking, hopping, pecking, preening, alert, wings folded) or in the air (its wingbeat, gliding, soaring, landing). */
function poseBird(F, a, t, dt) {
  const { body, neck, head, tail, wings, legs, L, B } = F;
  const anim = a.anim ?? 'stand';
  const air = !!a.air;
  const W = wingbeat(a.species, air ? anim : 'stand');
  F.phase = (F.phase + W.hz * dt) % 1;
  const ph = TAU * F.phase;
  body.position.set(0, F.rest.bodyY, 0);
  body.rotation.set(0, 0, 0);
  neck.rotation.set(0, 0, 0);
  head.rotation.set(0, 0, 0);
  head.position.set(0, 0.05 * L, 0.05 * L);
  tail.rotation.set(0, 0, 0);
  tail.scale.set(1, 1, 1);
  for (const l of legs) (l.hip.rotation.x = 0), (l.foot.rotation.x = 0);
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
  } else {
    // on the ground (on its perch): upright by its build, the wings folded along its back
    body.rotation.x = B.stand;
    head.rotation.x = -B.stand * 0.9;
    tail.rotation.x = -B.stand * 0.4 + 0.15 - (B.tailUp ?? 0);
    for (const l of legs) l.hip.rotation.x = -B.stand;
    const v = a.speed ?? 0;
    const gait = gaitOf(a.species, v);
    if (gait !== 'stand' && gait !== 'fly') {
      if (gait === 'hop') {
        // both feet together: up and down in bounds
        F.hopPh = ((F.hopPh ?? 0) + (v * dt) / (0.25 * L + 0.08)) % 1;
        const h = Math.max(0, Math.sin(TAU * F.hopPh));
        body.position.y += 0.12 * L * h;
        for (const l of legs) l.hip.rotation.x += 0.4 * h;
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
        neck.rotation.x = 0.9 * k;
        head.rotation.x = 0.4 * k;
        break;
      }
      case 'preen': {
        // the head turned back into the feathers of a wing, one side then the other
        const side = Math.sin(t * 0.5 + (a.seed ?? 0) * 7) > 0 ? 1 : -1;
        neck.rotation.set(0.3, side * 1.9, 0);
        head.rotation.set(0.6 + 0.15 * Math.sin(t * 9), 0, 0);
        break;
      }
      case 'alert': {
        // neck up, still, watching
        neck.rotation.x = -0.3;
        head.position.y += 0.04 * L;
        break;
      }
      default:
        // looking round now and then, in quick turns of the head
        head.rotation.y = 0.7 * Math.sin(Math.floor(t * 0.7 + (a.seed ?? 0) * 13) * 2.3);
    }
  }
  if (fold)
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
  const Sp = SPECIES[a.species];
  if (!air && Sp?.grounded && (a.speed ?? 0) > Sp.gaits.trot)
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

export class AnimalRenderer {
  constructor(parent) {
    // (all of them in a group: left out of the water's mirror at once, view.mirrorSkip)
    this.group = new THREE.Group();
    parent.add(this.group);
    this.parent = this.group;
    this.figs = new Map();
    // the birds' feathers close up by the tier (render/feathers.js; PLAN3 FK)
    this.feathers = new FeatherRenderer(this.group);
  }
  /** The tier's feathers (render/quality.js TIER_SECTIONS.feathers). */
  setTier(name) {
    this.feathers?.setTier(name);
  }
  /**
   * eye: the camera (in the world's frame). Far off they are drawn cheaply: built only once they
   * come within sight, their fur in fewer shells, no shadows; beyond HIDE_AT (by their kind) not
   * at all; a mouse in its nest neither.
   */
  update(world, time, dt, eye = null, sim = null) {
    const A = world?.animals ?? [];
    const seen = new Set();
    // (the bodies read from files: every species of the world's asked for at once, render/beasts.js)
    if (A.length !== this.asked) {
      this.asked = A.length;
      for (const sp of new Set(A.map((a) => a.species))) if (BEAST_SPECIES.includes(sp)) beastFigure(sp);
    }
    for (const a of A) {
      seen.add(a);
      let F = this.figs.get(a);
      // (its body an object of the library that came in after it was built: built again, with it)
      if (F && a.meshId && !F.fitted && fittedEntry(a)) {
        this.parent.remove(F.root);
        F.root.traverse((o) => o.skeleton?.dispose());
        this.figs.delete(a);
        F = null;
      }
      const kind = SPECIES[a.species]?.kind ?? 'feline';
      const d = eye ? Math.hypot(eye.x - a.p[0], eye.y - a.p[1], eye.z - a.p[2]) : 0;
      if (d > (HIDE_AT[kind] ?? 90) * (a.size ?? 1) ** 0.5 || a.hidden || a.dormant) {
        if (F) F.root.visible = false;
        continue;
      }
      if (!F) {
        F = buildAnimal(a.species, a.coat, a.size ?? 1, a);
        if (!F) continue; // (its body's file still coming)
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
      if (out) continue;
      // (fewer shells of fur, and no shadow, the farther off)
      const lod = animalLod(d);
      if (F.lod !== lod && F.setLod) (F.lod = lod), F.setLod(lod);
      if (F.lod !== lod) {
        F.lod = lod;
        for (const m of F.shells) setShells(m, SHELL_LOD[lod]);
        for (const m of F.casters) m.castShadow = lod < 2 && !(kind === 'mouse' || (kind === 'bird' && lod > 0));
        for (const m of F.details ?? []) m.visible = lod < 2;
      }
      if (F.world) {
        // (a snake: its body in the world's frame, rebuilt along where it lies)
        poseSnake(F, a, time, dt);
        continue;
      }
      F.root.position.set(a.p[0], a.p[1], a.p[2]);
      F.root.rotation.set(a.dead ? 0 : (a.pitch ?? 0), a.yaw ?? 0, a.dead ? Math.PI / 2 : a.air ? (a.roll ?? 0) : 0, 'YXZ');
      if (F.beast && a.dead) F.root.position.y += F.T.width * (a.size ?? 1); // (on its side: its flank on the ground)
      // (a cat's mood close up by the tier: sim/animalLife.js, render/quality.js TIER_SECTIONS.animalLife)
      if (F.kind === 'feline') {
        const T = LIVE.animalLife ?? MOOD_NEAR;
        F.moodL = { mood: d < T.mood, twitch: d < T.twitch, hackles: d < T.hackles, face: d < T.face };
      }
      poseAnimal(F, a.dead ? { species: a.species, anim: F.beast ? 'dead' : 'lie', speed: 0 } : a, time, dt);
      // (its groom, render/furGroom.js: its coat by the brushes; the wind and its motion through it; the weather, a.wx)
      if (F.shells?.length && F.groomed !== (a.groom ?? groomPresetOf(a.species, a.coat))) applyAnimalGroom(F, a);
      // (hidden behind the world: its fur is not seen, its shadow has none: not moved)
      if (F.groomed !== undefined && !F.root.userData.occluded) updateCreatureFur(F, dt, a.wx);
    }
    // the feathers: cards on the nearest birds, the shading's state on the others near (render/feathers.js)
    if (this.feathers) this.featherStats = this.feathers.update(world, this.figs, eye, dt, time, sim);
    for (const [a, F] of this.figs)
      if (!seen.has(a)) {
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
  const groups = new Map();
  root.traverse((o) => {
    if (!o.isMesh || keep.has(o) || o.isSkinnedMesh || Array.isArray(o.material)) return;
    for (let p = o; p && p !== root; p = p.parent) if (!p.visible) return;
    const m = o.material;
    const kind = m.userData.fur ? 'fur' : m.userData.feather ? 'feather' : isPlain(m) ? 'plain' : 'mat';
    const key = (kind === 'mat' ? m.uuid : kind === 'plain' ? 'plain' + m.side : kind) + (detail.has(o) ? '|d' : '');
    const g = groups.get(key) ?? groups.set(key, { kind, detail: detail.has(o), list: [] }).get(key);
    g.list.push(o);
  });
  F.shells = [];
  F.casters = [];
  F.details = [];
  F.merged = [];
  const box = new THREE.Box3();
  // (one skeleton for all its meshes: its bones' matrices uploaded once a frame, not once each)
  const bones = [...groups.values()].flatMap((g) => g.list);
  const boneOf = new Map(bones.map((o, k) => [o, k]));
  const skeleton = new THREE.Skeleton(bones, bones.map(() => IDENTITY.clone()));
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
    const uv = kind === 'feather' ? new Float32Array(nv * 2) : null;
    const si = new Uint16Array(nv * 4);
    const sw = new Float32Array(nv * 4);
    const A = kind === 'fur' ? new Float32Array(nv * 4) : kind === 'feather' ? new Float32Array(nv * 4) : kind === 'plain' ? new Float32Array(nv * 3) : null; // fur aFurA, feather aFeat, plain colour
    const B = kind === 'fur' ? new Float32Array(nv * 2) : kind === 'plain' ? new Float32Array(nv * 2) : null; // fur aFurB, plain aPlain
    const E = kind === 'plain' ? new Float32Array(nv * 3) : null;
    // (the fur: each vertex's place and normal in the creature's rest frame, its part and its part's frame, for its groom: render/furGroom.js)
    const GR = kind === 'fur' ? { rest: new Float32Array(nv * 3), nrm: new Float32Array(nv * 3), part: new Uint8Array(nv), bone: new Uint16Array(nv), rot: new Float32Array(bones.length * 9) } : null;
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
        if (uv && T) {
          uv[v * 2] = T.getX(k);
          uv[v * 2 + 1] = T.getY(k);
        }
        si[v * 4] = bone;
        sw[v * 4] = 1;
        if (kind === 'fur') {
          A.set([fu.furLen, fu.part, fu.s, fu.density], v * 4);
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
          GR.part[v] = fu.part;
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
      geo.setAttribute('aShell', new THREE.InstancedBufferAttribute(Float32Array.from({ length: SHELLS }, (_, k) => k / (SHELLS - 1)), 1));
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
    mesh.receiveShadow = true;
    mesh.userData.parts = list.length;
    root.add(mesh);
    for (const o of list) o.visible = false; // (a bone now: posed, not drawn)
    if (kind === 'fur') F.shells.push(mesh);
    if (mesh.castShadow) F.casters.push(mesh);
    if (isDetail) F.details.push(mesh);
    F.merged.push(mesh);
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
