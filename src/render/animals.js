import * as THREE from 'three';
import { SPECIES, COATS } from '../models/animal.js';
import { gaitOf } from '../sim/animals.js';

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
 */
const SHELLS = 8;
const TAU = Math.PI * 2;

/** The fur: shells, strands, the coat's pattern. part: 0 trunk, 1 leg, 2 head, 3 tail, 4 muzzle (pale), 5 mane, 6 pale (a scut, an ear's inside). */
function furMaterial(coat, furLen, part, { s = 1, density = 260, axis = 0, off = 0 } = {}) {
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
  };
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.93 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aShell;\nuniform float uFur;\nvarying float vShell;\nvarying vec3 vFP;\nvarying vec3 vFN;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vShell = aShell;
vFP = position;
vFN = normal;
// (the shells out along the normal, drooping a little towards their tips)
transformed += normal * aShell * uFur;
transformed.y -= aShell * aShell * uFur * 0.3;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform vec3 uBase, uStripe, uBelly, uMane;
uniform float uPattern, uPart, uS, uDensity, uAxis, uOff;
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
  // the strands: a cell of the surface a strand; past the first shell, only where it is long enough
  vec3 q = floor(vFP * uDensity);
  float len = fh(q);
  if (vShell > 0.01 && len < vShell * 0.92 + 0.06) discard;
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
  diffuseColor.rgb = c;
}`);
  };
  m.customProgramCacheKey = () => 'animal-fur-v1';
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
  m.frustumCulled = false;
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
  for (const x of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.02 * s * hs, 8, 6), em);
    eye.position.set(x * 0.055 * s * hs, 0.025 * s * hs, 0.105 * s * hs);
    const pupil = new THREE.Mesh(new THREE.BoxGeometry(0.005 * s * hs, 0.03 * s * hs, 0.005 * s * hs), DARK);
    pupil.position.set(x * 0.058 * s * hs, 0.025 * s * hs, 0.123 * s * hs);
    face.add(eye, pupil);
    const er = (house ? 0.055 : 0.04) * s * hs, eh = (house ? 0.085 : 0.05) * s * hs;
    const ear = furred(new THREE.ConeGeometry(er, eh, 8).scale(1, 1, 0.45), mk(2, fur * 0.4, { axis: 1 }));
    ear.position.set(x * 0.075 * s * hs, 0.11 * s * hs, -0.02 * s * hs);
    ear.rotation.z = -x * 0.35;
    face.add(ear);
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
  return { kind: 'feline', root, body, neck, head, jaw, tongue, tail, legs, s, phase: 0, rest: { bodyY: 0.66 * s, neck: -0.45 } };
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

export function buildAnimal(species = 'cat', coat, size = 1) {
  const S = SPECIES[species] ?? SPECIES.cat;
  return S.kind === 'feline' ? buildFeline(SPECIES[species] ? species : 'cat', coat, size) : buildSmall(species, coat, size);
}

// the legs' phase offsets per gait (of the stride: 0..1)
const OFFSETS = {
  walk: { LH: 0, LF: 0.25, RH: 0.5, RF: 0.75 },
  trot: { LF: 0, RH: 0, RF: 0.5, LH: 0.5 },
  run: { LH: 0, RH: 0.08, LF: 0.5, RF: 0.58 },
  bound: { LH: 0, RH: 0.03, LF: 0.5, RF: 0.55 },
  hop: { LH: 0, RH: 0, LF: 0.5, RF: 0.55 },
};
const STRIDE = { walk: 0.9, trot: 1.3, run: 2.6, bound: 2.4, hop: 2.2 };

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
  const v = a.speed ?? 0;
  const gait = gaitOf(a.species, v);
  const anim = a.anim ?? 'stand';
  if (gait !== 'stand') F.phase = (F.phase + (v * dt) / (STRIDE[gait] * Math.max(0.05, F.kind === 'feline' ? F.s : 0.25 * F.s))) % 1;
  resetPose(F);
  if (F.kind === 'feline') poseFeline(F, a, anim, gait, t);
  else if (F.kind === 'squirrel') poseSquirrel(F, a, anim, gait, t);
  else poseRabbit(F, a, anim, gait, t);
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

export class AnimalRenderer {
  constructor(parent) {
    this.parent = parent;
    this.figs = new Map();
  }
  update(world, time, dt) {
    const A = world?.animals ?? [];
    const seen = new Set();
    for (const a of A) {
      let F = this.figs.get(a);
      if (!F) {
        F = buildAnimal(a.species, a.coat, a.size ?? 1);
        this.parent.add(F.root);
        this.figs.set(a, F);
      }
      seen.add(a);
      F.root.position.set(a.p[0], a.p[1], a.p[2]);
      F.root.rotation.set(a.dead ? 0 : (a.pitch ?? 0), a.yaw ?? 0, a.dead ? Math.PI / 2 : 0, 'YXZ');
      poseAnimal(F, a.dead ? { species: a.species, anim: 'lie', speed: 0 } : a, time, dt);
    }
    for (const [a, F] of this.figs)
      if (!seen.has(a)) {
        this.parent.remove(F.root);
        F.root.traverse((o) => {
          o.geometry?.dispose();
          if (o.material && o.material !== DARK && o.material !== PINK) o.material.dispose?.();
        });
        this.figs.delete(a);
      }
  }
}
