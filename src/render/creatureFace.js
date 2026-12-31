/**
 * A creature's face close up (WP-ANIMALHEADS, round 403, FEAT-470 stage 1; the lead's shot of the cat's head in the Rig:
 * the nose a shiny brown ball, the eyes flat green discs with black dots). One code for every creature of parts
 * (render/animals.js buildParted; the dogs' renderer switches its rung too), each species only its data
 * (src/files/rules/creatureFace.json species; one not named keeps its face as it was). The people's tools where they fit:
 * the pupil by the light at the eyes (operator/eyeAim.js eyeLuxAt, operator/eyeLife.js pupilMm), the nose's leather
 * (render/noseLeather.js), the fur short round the eyes and nose (render/furClose.js shortFaceFur).
 *
 *  - **The head and muzzle** (shapeCreatureFace, as it is built, before shortFaceFur): a figure's part that is an ellipsoid
 *    remade finer (its segments), so its outline and the shapes on it hold close up; the muzzle's whisker pads (two
 *    bulges), its philtrum (a groove down the middle) and its front a little flatter; the ears' fronts in the pale part
 *    (their inner fur, longer: closeCreatureFace, after shortFaceFur).
 *  - **The nose leather** (closeCreatureFace, after noseLeather): the nose's sphere a cat's leather: wide at the top and
 *    tilted back, narrowing to its tip over the philtrum, two comma nostrils pushed in with a dark nostril in each, the
 *    notch under it. Its far twin (render/noseLeather.js) keeps the plain ball. Matte: its species' roughness (fur.json
 *    nose.species).
 *  - **The eyes**: each eye's ball remade with the iris a flat disc set back under the limbus (its colours from the
 *    figure's eye colour: a radial grain of fibres, a lighter inner ring, a darker limbal ring), a clear cornea domed over
 *    it (only its reflection, added: its highlight and the sky over an iris with real depth under it), the pupil (the
 *    figure's own, posed by the mood) a lens on the iris, a slit or round by species, as wide as the light at its eyes asks
 *    (creatureFaceLight: the people's pupil diameter for that lux, mapped on the species' widths, eased by its tau).
 *  - **Whiskers** in rows on the pads, tapered, fanned, drooping and swept back; **the lips'** dark line under the pads and
 *    down the philtrum.
 *
 * Detail by distance (the user's rule): the shapes are the creature's at every rung (cheap); the close eyes, the corneas,
 * the nostrils, the lips and the whiskers are drawn at the rules' close rungs only (lodMax: render/animals.js animalLod).
 * Merged (render/animals.js mergeCreature: F.faceParts their own draws, F.faceDraws) those draws are hidden past them and
 * the eyes' plain twins (the figure's own balls, children of the eyes, merged with the plain parts) shown; not merged the
 * eyes' geometry and material swapped. The pupils are drawn at every rung (on the iris close up, on the ball further).
 *
 * Stage 2 (WP-ANIMALHEADS2, round 404): every other species its data, the code only where a figure asked for it: a dog's
 * breed its own entry over the dog's ('dog:<breed>', objects merged key by key); an ellipsoid fitted where its box falls
 * short of it (a coarse sphere); a muzzle of another shape kept, its whiskers and lips on its surface as it is (a dog's
 * tapered one), a mouse's on its head; the eyes found where the figure names none (a squirrel's, a rabbit's, a mouse's:
 * its two glowing balls), turned out by the species' aim, their iris the species' colour where it names one (a dog's
 * eyes, dark balls far off); a pupil made where the figure has none (drawn close up only), round, an upright slit or a
 * lying bar (pupilScale: a round one larger all round, a bar taller, never past the iris); and a skinned beast's face (the
 * hoofed animals and the fox: beastFaceTemplate finds its eyes and nostrils on its plain parts and moves them onto bones of
 * their own, beastCreatureFace draws its close eyes, soft flared nostril slits and muzzle hair on its head bone, its
 * plain ones at nothing close up).
 *
 * Stage 3 (WP-ANIMALHEADS3, round 424): the last families by the same code and data. The birds (render/animals.js
 * buildBird): their eyes found (a pair of plain balls with their pupils by them where none glows: a songbird's), their
 * figure's pupils taken as the iris's lens and widened by the light (eye.findPupils), an eye ring and a nictitating
 * membrane (eyeRims), the beak's nares and cere, a bird of prey's brow ridge (birdBeak, birdBrows). The boar (its
 * nostrils in its disc: nostrils.facing) and the elephant (its nostrils at the end of its trunk: nostrils.bone,
 * beastFaceTemplate's tip). A beast from its own rigged library body (render/fittedBeast.js skinParts): its face found on
 * its mesh as on a drawn beast's plain parts. The sculpted apes and monkeys (render/apes.js, render/monkeys.js:
 * sculptCreatureFace): human-like eyes with their whites (eye.sclera) on followers of their eyes' bones, the painted
 * eyeballs at nothing close up, round pupils by the light, nostrils found on the sculpted nose, lips on the lips' bones.
 *
 * WP-ANIMALEYES (round 428; the lead's close-ups: a tiger's eyes under a dark band, a horse's a dark crescent, an eagle's
 * cere out of its head's side): a figure's eye ball is mostly sunk in its head, so the iris set back under the limbus lay
 * behind the skin; the close eye is moved out along its axis till its iris is before the head's own surface (eyeOut, the
 * rules' fit), and a bird's cere and nares lie on its beak's own surface where it is out of the feathers (birdBeak).
 *
 * WP-ANIMALFACE2 (round 450, FEAT-470's left): the brow whiskers (supraorbital vibrissae: the cats, the dogs, the fox, the
 * rabbit and the rodents; species.*.browWhiskers) over each eye, out of the head's surface at the brow's height, drawn as
 * the muzzle's whiskers but at the closest rung only (their own material's userData.faceLod: browWhiskersGeometry); the
 * pupils by the mood × the light (moodPupil by the pupil's kind, the rules' mood: a cat's slit to a disc in fright, a
 * dog's round one less, a bar a little, calm narrower; a creature's own mood, else read off what it does: moodOf; the made
 * and a bird's own pupils eased by creatureFaceMood, a cat's posed by render/animals.js poseCatMood); a bird's
 * nictitating membrane swept across the cornea from its front corner and back as it blinks (creatureFaceBlink every few
 * seconds, membraneFill: its vertices rewritten, in its merged draw's share where merged: F.faceMerged).
 *
 *   CREATURE_FACE                       the rules
 *   faceRules(species)                  → a species' entry (its `as` resolved; 'species:variant' else the species'), or null
 *   ellipsoidOf(geometry, tol?)         → { c, h } an axis-aligned ellipsoid (its box's, else fitted), or null
 *   faceAt(rung)                        whether the close face is drawn at a rung
 *   shapeCreatureFace(F, species)       the head, muzzle and ears shaped (before shortFaceFur) → bool
 *   closeCreatureFace(F, species)       the nose, the eyes, pupils, whiskers, lips, the ears' inner fur (after noseLeather);
 *                                       F.face, F.faceParts → bool
 *   creatureFaceLod(F, rung)            the close face or the plain one by the rung → whether the close one is drawn
 *   creatureFaceLight(F, dt, scene?)    the pupils' width by the light at the eyes (F.pupilWide, read by the pose)
 *   irisTexture(colour, R)              the iris's texture for an eye colour (linear rgb; cached)
 *   pupilScale(F, pupil, wide, shut?)   a pupil's scale for its width by its kind (the cat's mood pose, the made pupils)
 *   beastFaceTemplate(sp, bones, plain, hide)  a skinned beast's face found once per template → its face bones and parts, or null
 *   beastCreatureFace(F, face, sp, bones)       its close face on its head bone (F.face; F.face.hide its face bones) → bool
 *   sculptCreatureFace(F, sp, face, rest, prims, BI)  a sculpted primate's close face → a holder { root, face, gaze } or null
 *   sculptFaceFollow(holder)            its eyes' followers set to its eyes' bones as posed
 *   surfaceOut(tris, c, axis, r, ring, rays)  how far out along axis a surface lies: { mid, ring (mean), each }
 *   eyeOut(tris, c, axis, r, ball)      how far a close eye moves out so its iris is before the surface (≥ 0)
 *   browWhiskersGeometry(B, tris, c, r, s, U, Fw)  one eye's brow whiskers (WP-ANIMALFACE2) → BufferGeometry
 *   moodOf(a)                           a creature's mood for its pupils (its own, else read off what it does)
 *   moodPupil(R, mood)                  the pupils' width factor for a mood by the species' pupil kind
 *   creatureFaceMood(F, a, dt)          the made pupils' mood factor eased (before creatureFaceLight) → it
 *   creatureFaceBlink(F, dt, a?)        a bird's membrane swept as it blinks → its closing now (0..1)
 *   membraneFill(S, t, pos, nrm, o?)    a membrane's places (and normals) at a closing t
 */
import * as THREE from 'three';
import RULES from '../files/rules/creatureFace.json' with { type: 'json' };
import { eyeLuxAt } from '../operator/eyeAim.js';
import { pupilMm, EYE_RULES } from '../operator/eyeLife.js';
import { fieldAt } from './sculpt.js';

export const CREATURE_FACE = RULES;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
};

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
/** b's keys over a's, objects key by key (an entry's `as`: only what it changes). */
const deepOver = (a, b) => {
  const o = { ...a };
  for (const [k, v] of Object.entries(b)) o[k] = isObj(v) && isObj(a?.[k]) ? deepOver(a[k], v) : v;
  return o;
};
/**
 * A species' entry, its `as` (another entry under its own keys, object by object) resolved; null: none. A key
 * 'species:variant' (a dog's breed: 'dog:husky') its own entry where the rules have one, else its species'.
 */
export function faceRules(species) {
  const S = RULES.species ?? {};
  const key = S[species] ? species : String(species ?? '').split(':')[0];
  let R = S[key];
  if (!R) return null;
  for (let k = 0; R.as && k < 4; k++) {
    const base = S[R.as];
    const { as: _as, ...own } = R;
    R = base ? { ...deepOver(base, own), as: base.as } : own;
  }
  const { as: _a, ...out } = R;
  return out;
}
/** Whether the close face is drawn at a rung (0 close, 1 near, 2 far). */
export const faceAt = (rung = 0) => (rung ?? 0) <= (RULES.lodMax ?? 1);

/* ───────────────────────── geometry helpers ───────────────────────── */

/**
 * A mesh's geometry as an axis-aligned ellipsoid in its own frame ({ c, h }), or null when it is not one. Its box first
 * (exact for a sphere whose segments reach its sides); else (WP-ANIMALHEADS2: a coarse sphere, an odd number of segments
 * round it, its box short of the sphere: a dog's nose, a squirrel's muzzle) the ellipsoid fitted through its points.
 */
export function ellipsoidOf(geo, tol = 0.02) {
  const P = geo?.attributes?.position;
  if (!P || P.count < 20) return null;
  geo.computeBoundingBox();
  const c = geo.boundingBox.getCenter(new THREE.Vector3()), h = geo.boundingBox.getSize(new THREE.Vector3()).multiplyScalar(0.5);
  if (!(h.x > 0 && h.y > 0 && h.z > 0)) return null;
  const v = new THREE.Vector3();
  const fits = (c, h) => {
    for (let i = 0; i < P.count; i++) if (Math.abs(v.fromBufferAttribute(P, i).sub(c).divide(h).length() - 1) > tol) return false;
    return true;
  };
  if (fits(c, h)) return { c, h };
  // (a x² + b y² + c z² + d x + e y + f z = 1 by least squares, in the box's frame and units)
  const A = Array.from({ length: 6 }, () => new Float64Array(7));
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i).sub(c).divide(h);
    const q = [v.x * v.x, v.y * v.y, v.z * v.z, v.x, v.y, v.z];
    for (let r = 0; r < 6; r++) {
      for (let s = 0; s < 6; s++) A[r][s] += q[r] * q[s];
      A[r][6] += q[r];
    }
  }
  const x = solve(A);
  if (!x || !(x[0] > 0 && x[1] > 0 && x[2] > 0)) return null;
  const o = [-x[3] / (2 * x[0]), -x[4] / (2 * x[1]), -x[5] / (2 * x[2])];
  const k = 1 + x[0] * o[0] * o[0] + x[1] * o[1] * o[1] + x[2] * o[2] * o[2];
  if (!(k > 0)) return null;
  const c2 = new THREE.Vector3(c.x + o[0] * h.x, c.y + o[1] * h.y, c.z + o[2] * h.z);
  const h2 = new THREE.Vector3(Math.sqrt(k / x[0]) * h.x, Math.sqrt(k / x[1]) * h.y, Math.sqrt(k / x[2]) * h.z);
  return fits(c2, h2) ? { c: c2, h: h2 } : null;
}
/** A linear system (rows [a…, b]) solved by elimination with pivoting; null: singular. */
function solve(A) {
  const n = A.length;
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
    if (Math.abs(A[p][i]) < 1e-12) return null;
    [A[i], A[p]] = [A[p], A[i]];
    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const f = A[r][i] / A[i][i];
      for (let s = i; s <= n; s++) A[r][s] -= f * A[i][s];
    }
  }
  return A.map((row, i) => row[n] / row[i]);
}

/**
 * A part's surface seen from its box's middle (WP-ANIMALHEADS2: a muzzle that is not an ellipsoid, a dog's tapered one, a
 * mouse's head): at a unit direction u (its half sizes' units) its point, the points nearest that way weighted. → (u) → Vector3 in its frame.
 */
function radialSurface(geo, E, sharp = 40) {
  const P = geo.attributes.position, pts = [];
  const v = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i).sub(E.c).divide(E.h);
    const l = v.length();
    if (l > 1e-6) pts.push([v.x / l, v.y / l, v.z / l, l]);
  }
  return (u) => {
    let w = 0, s = 0;
    for (const [x, y, z, l] of pts) {
      const k = Math.exp(sharp * (x * u.x + y * u.y + z * u.z - 1));
      (w += k), (s += k * l);
    }
    const l = w > 0 ? s / w : 1;
    return new THREE.Vector3(E.c.x + u.x * l * E.h.x, E.c.y + u.y * l * E.h.y, E.c.z + u.z * l * E.h.z);
  };
}

/** Normals worked out from the faces, and made one where vertices share a place (a sphere's seam and poles). */
function weldNormals(g) {
  g.computeVertexNormals();
  const P = g.attributes.position.array, N = g.attributes.normal.array, at = new Map();
  for (let i = 0; i < P.length / 3; i++) {
    const k = `${Math.round(P[i * 3] * 1e6)},${Math.round(P[i * 3 + 1] * 1e6)},${Math.round(P[i * 3 + 2] * 1e6)}`;
    const l = at.get(k);
    if (l) l.push(i);
    else at.set(k, [i]);
  }
  for (const ids of at.values()) {
    if (ids.length < 2) continue;
    let x = 0, y = 0, z = 0;
    for (const i of ids) (x += N[i * 3]), (y += N[i * 3 + 1]), (z += N[i * 3 + 2]);
    const l = Math.hypot(x, y, z) || 1;
    for (const i of ids) N.set([x / l, y / l, z / l], i * 3);
  }
  g.attributes.normal.needsUpdate = true;
  return g;
}

/** A unit sphere (segments [around, up]), its poles on ±y, its seam at the back (−z): the shapes below sit on its front. */
function unitSphere([ws, hs]) {
  return new THREE.SphereGeometry(1, ws, hs).rotateY(-Math.PI / 2);
}

/** A furred part's geometry remade from g (the unit sphere's, shaped: in its own units u, → its place by E), keeping its shells' instancing. */
function furredGeometry(old, g, E) {
  const P = g.attributes.position;
  for (let i = 0; i < P.count; i++) P.setXYZ(i, E.c.x + P.getX(i) * E.h.x, E.c.y + P.getY(i) * E.h.y, E.c.z + P.getZ(i) * E.h.z);
  weldNormals(g);
  g.setAttribute('aFurK', new THREE.BufferAttribute(new Float32Array(P.count).fill(1), 1));
  for (const [k, a] of Object.entries(old.attributes)) if (a.isInstancedBufferAttribute) g.setAttribute(k, a);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

/** The muzzle's shape at a unit direction u (its half sizes' units, x to its left): its pads, philtrum and flat front. */
function muzzleAt(u, M) {
  let k = 1;
  if (M.pads) {
    const [ax, ay, az] = M.pads.at;
    for (const s of [-1, 1]) {
      const d2 = (u.x - s * ax) ** 2 + (u.y - ay) ** 2 + (u.z - az) ** 2;
      k += M.pads.out * Math.exp(-d2 / (M.pads.r * M.pads.r));
    }
  }
  if (M.philtrum && u.z > 0) {
    const P = M.philtrum;
    k -= P.in * Math.exp(-((u.x / P.w) ** 2)) * ss(P.y[0], P.y[0] + 0.2, u.y) * (1 - ss(P.y[1] - 0.2, P.y[1], u.y)) * u.z;
  }
  const out = u.clone().multiplyScalar(k);
  if (M.flat && u.z > 0) out.z *= 1 - M.flat * u.z * u.z;
  return out;
}

/** The nose's leather at a unit direction u (its sphere's units): its top wide and tilted back, its tip over the philtrum, its nostrils and notch. */
function noseAt(u, N) {
  const out = new THREE.Vector3(u.x * (N.tip + (N.top - N.tip) * ss(-1, 0.6, u.y)), u.y * N.height, u.z * N.depth);
  if (u.y > 0) out.z -= N.tilt * u.y * u.y;
  const front = Math.max(0, u.z);
  if (N.nostril) {
    const R = N.nostril;
    for (const s of [-1, 1]) {
      const c = Math.cos(s * R.turn), sn = Math.sin(s * R.turn);
      const dx = u.x - s * R.at[0], dy = u.y - R.at[1];
      const a = (dx * c + dy * sn) / R.r[0], b = (-dx * sn + dy * c) / R.r[1];
      out.z -= R.in * N.depth * Math.exp(-(a * a + b * b)) * front;
    }
  }
  if (N.notch) out.z -= N.notch.in * N.depth * Math.exp(-((u.x / N.notch.w) ** 2)) * ss(-0.2, -1, u.y) * front;
  return out;
}

const _v = new THREE.Vector3(), _m = new THREE.Matrix4();

/** The furred meshes of F under its head that are not under its jaw, with their part. */
function headFur(F) {
  const out = [];
  const jaw = new Set();
  F.jaw?.traverse?.((o) => jaw.add(o));
  (F.head?.isObject3D ? F.head : F.root)?.traverse((o) => {
    if (o.isInstancedMesh && o.material?.userData?.fur && !jaw.has(o)) out.push({ o, part: o.material.userData.fur.part });
  });
  return out;
}
const earsOf = (F) => {
  const out = [];
  for (const e of F.catEars ?? F.ears ?? []) (e?.m ?? e)?.traverse?.((o) => o.isInstancedMesh && o.material?.userData?.fur && out.push(o));
  return out;
};

/* ───────────────────────── the head and muzzle (before shortFaceFur) ───────────────────────── */

/** The head's and muzzle's ellipsoids remade finer, the muzzle's pads, philtrum and flat front (see the head of this file). → bool */
export function shapeCreatureFace(F, species) {
  const R = faceRules(species);
  if (!R || !F?.root) return false;
  const ears = new Set(earsOf(F));
  const fur = headFur(F).filter((p) => !ears.has(p.o));
  let head = null, muzzle = null;
  for (const p of fur) {
    const s = p.o.geometry.boundingSphere ?? (p.o.geometry.computeBoundingSphere(), p.o.geometry.boundingSphere);
    if (p.part === 2 && (!head || s.radius > head.geometry.boundingSphere.radius)) head = p.o;
    if (p.part === 4 && !muzzle) muzzle = p.o;
  }
  let done = false;
  let headE = null;
  if (head && R.head?.segments) {
    const E = ellipsoidOf(head.geometry);
    if (E) {
      const old = head.geometry;
      head.geometry = furredGeometry(old, unitSphere(R.head.segments), E);
      old.dispose();
      headE = E;
      done = true;
    }
  }
  if (muzzle && R.muzzle) {
    const E = ellipsoidOf(muzzle.geometry);
    if (E) {
      const old = muzzle.geometry;
      const g = unitSphere(R.muzzle.segments ?? [32, 20]);
      const P = g.attributes.position;
      for (let i = 0; i < P.count; i++) {
        const w = muzzleAt(_v.fromBufferAttribute(P, i), R.muzzle);
        P.setXYZ(i, w.x, w.y, w.z);
      }
      muzzle.geometry = furredGeometry(old, g, E);
      old.dispose();
      F.faceMuzzle = { mesh: muzzle, E, at: (u) => muzzleAt(u, R.muzzle).multiply(E.h).add(E.c) };
      done = true;
    } else {
      // (WP-ANIMALHEADS2: a muzzle of another shape, a dog's tapered one: kept, its whiskers and lips on its surface as it is)
      muzzle.geometry.computeBoundingBox();
      const B = muzzle.geometry.boundingBox;
      const E2 = { c: B.getCenter(new THREE.Vector3()), h: B.getSize(new THREE.Vector3()).multiplyScalar(0.5) };
      F.faceMuzzle = { mesh: muzzle, E: E2, at: radialSurface(muzzle.geometry, E2) };
      done = true;
    }
  }
  // (WP-ANIMALHEADS2: no muzzle of its own, a mouse's: its whiskers and lips on its head's front)
  if (!F.faceMuzzle && head && R.whiskers?.on === 'head') {
    let E = headE;
    if (!E) {
      head.geometry.computeBoundingBox();
      const B = head.geometry.boundingBox;
      E = { c: B.getCenter(new THREE.Vector3()), h: B.getSize(new THREE.Vector3()).multiplyScalar(0.5) };
    }
    F.faceMuzzle = { mesh: head, E, at: headE ? (u) => u.clone().multiply(E.h).add(E.c) : radialSurface(head.geometry, E) };
  }
  // (the ears' fronts in the pale part: their inner fur, render/animals.js mergeCreature reads aFurPart)
  if (R.ears) for (const o of ears) {
    const g = o.geometry, N = g.attributes.normal;
    if (!N) continue;
    const A = new Float32Array(N.count).fill(o.material.userData.fur.part);
    let n = 0;
    for (let i = 0; i < N.count; i++) if (N.getZ(i) > R.ears.inner) (A[i] = 6), n++;
    if (n) g.setAttribute('aFurPart', new THREE.BufferAttribute(A, 1));
    done = true;
  }
  return done;
}

/* ───────────────────────── materials ───────────────────────── */

const MATS = new Map();
const keep = (m) => ((m.dispose = () => {}), m);
/**
 * A plain material of the face (a colour, its roughness), shared; lod (WP-ANIMALFACE2): the last rung its parts are drawn
 * at, closer than the close face's (userData.faceLod: a draw of its own, merged; creatureFaceLod).
 */
function faceMat(colour, rough, lod = null) {
  const k = `p|${colour.join(',')}|${rough}${lod == null ? '' : '|l' + lod}`;
  if (!MATS.has(k)) {
    const m = keep(new THREE.MeshStandardMaterial({ color: new THREE.Color(...colour), roughness: rough }));
    if (lod != null) m.userData.faceLod = lod;
    MATS.set(k, m);
  }
  return MATS.get(k);
}
/** The cornea: black, only its reflection added over what is under it (the iris seen through it). */
function corneaMat(rough) {
  const k = `c|${rough}`;
  if (!MATS.has(k)) MATS.set(k, keep(new THREE.MeshStandardMaterial({ color: 0x000000, roughness: rough, metalness: 0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));
  return MATS.get(k);
}
const hashS = (x) => {
  const s = Math.sin(x * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
/** The iris's texture for an eye colour (linear rgb), R the species' eye rules: fibres, an inner ring, a limbal ring, the rim past it. Cached. */
export function irisTexture(colour, R) {
  const k = `t|${colour.map((x) => x.toFixed(3)).join(',')}|${R.texture}|${R.limbus}|${R.collar}|${R.fibres}|${R.sclera ?? ''}`;
  if (MATS.has(k)) return MATS.get(k);
  const n = R.texture ?? 128, data = new Uint8Array(n * n * 4);
  // (the fibres: a sum of waves round the eye, each its own phase)
  const waves = Array.from({ length: 6 }, (_, j) => ({ k: 7 + j * 11, p: hashS(j + 1) * 6.283, a: 0.5 / (1 + j * 0.4) }));
  const toS = (x) => Math.round(255 * clamp(x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055, 0, 1));
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n) * 2 - 1, y = ((j + 0.5) / n) * 2 - 1, r = Math.hypot(x, y), a = Math.atan2(y, x);
      let f = 0;
      for (const w of waves) f += w.a * Math.sin(a * w.k + w.p + r * 3 * w.a);
      let s = 1 - R.fibres * (0.5 + 0.5 * f) * ss(0.12, 0.35, r);
      // (the inner ring lighter and warmer, the limbal ring darker, the middle (under the pupil) and the rim past it dark)
      const collar = 1 + (R.collar - 1) * Math.exp(-(((r - 0.32) / 0.1) ** 2));
      s *= collar * (1 - R.limbus * ss(0.78, 0.98, r)) * (0.35 + 0.65 * ss(0.05, 0.16, r));
      // (WP-ANIMALHEADS3: an ape's eye its white past the iris, eye.sclera, shaded a little darker at its edge; else the rim dark)
      const W = R.sclera;
      const rim = W ? ss(0.9, 0.97, r) : ss(0.97, 1.0, r);
      const c = colour.map((v, ch) => {
        const warm = ch === 0 ? 1.08 : ch === 2 ? 0.85 : 1;
        const out = W ? W[ch] * (1 - 0.25 * ss(1.0, 1.4, r)) : v * 0.12;
        return (v * s * (collar > 1.02 ? warm : 1)) * (1 - rim) + out * rim;
      });
      data.set([toS(c[0]), toS(c[1]), toS(c[2]), 255], (j * n + i) * 4);
    }
  const t = new THREE.DataTexture(data, n, n);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  MATS.set(k, t);
  return t;
}
function irisMat(colour, R) {
  const k = `i|${colour.map((x) => x.toFixed(3)).join(',')}${R.sclera ? '|w' + R.sclera.join(',') : ''}`;
  if (!MATS.has(k)) MATS.set(k, keep(new THREE.MeshStandardMaterial({ color: 0xffffff, map: irisTexture(colour, R), roughness: 0.55 })));
  return MATS.get(k);
}

/* ───────────────────────── the eyes ───────────────────────── */

/** An eye's ball of radius r with its iris a disc set back under the limbus (uv: the iris's texture, planar on its front). → { geo, zIris } */
function eyeBall(r, R) {
  const g = new THREE.SphereGeometry(r, R.segments?.[0] ?? 32, R.segments?.[1] ?? 20).rotateX(Math.PI / 2);
  const P = g.attributes.position, U = g.attributes.uv;
  const rl = R.iris * r, zl = r * Math.sqrt(Math.max(0, 1 - R.iris * R.iris)), zi = zl - R.recess * r;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), q = Math.hypot(x, y);
    if (z > 0 && q < rl) P.setZ(i, zl - R.recess * r * ss(0, 0.3, 1 - q / rl));
    U.setXY(i, (x / rl) * 0.5 + 0.5, (y / rl) * 0.5 + 0.5);
  }
  weldNormals(g);
  g.computeBoundingSphere();
  return { geo: g, zIris: zi, zLimb: zl, rLimb: rl };
}
/** The cornea over the iris: a dome from the limbus ring (rl at zl) up dome × r. */
function corneaDome(r, rl, zl, R) {
  const nr = R.cornea?.rings ?? 8, ns = R.segments?.[0] ?? 32, H = R.dome * r;
  const pos = [], nrm = [], idx = [];
  for (let j = 0; j <= nr; j++) {
    const q = (rl * j) / nr, z = zl + H * Math.sqrt(Math.max(0, 1 - (q / rl) ** 2));
    for (let k = 0; k <= ns; k++) {
      const a = (k / ns) * Math.PI * 2, x = q * Math.cos(a), y = q * Math.sin(a);
      pos.push(x, y, z);
      _v.set(x / (rl * rl), y / (rl * rl), (z - zl) / (H * H)).normalize();
      nrm.push(_v.x, _v.y, _v.z);
    }
  }
  for (let j = 0; j < nr; j++)
    for (let k = 0; k < ns; k++) {
      const a = j * (ns + 1) + k, b = a + ns + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

/** A tube along points (its radius at each), sides around it, capped by its narrowing. */
function tube(points, radii, sides = 4) {
  const pos = [], nrm = [], idx = [];
  const t = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < points.length; i++) {
    t.subVectors(points[Math.min(points.length - 1, i + 1)], points[Math.max(0, i - 1)]).normalize();
    a.crossVectors(t, Math.abs(t.y) > 0.9 ? _v.set(1, 0, 0) : up).normalize();
    b.crossVectors(t, a);
    for (let k = 0; k <= sides; k++) {
      const ang = (k / sides) * Math.PI * 2, c = Math.cos(ang), s = Math.sin(ang);
      const nx = a.x * c + b.x * s, ny = a.y * c + b.y * s, nz = a.z * c + b.z * s;
      pos.push(points[i].x + nx * radii[i], points[i].y + ny * radii[i], points[i].z + nz * radii[i]);
      nrm.push(nx, ny, nz);
    }
  }
  for (let i = 0; i < points.length - 1; i++)
    for (let k = 0; k < sides; k++) {
      const p = i * (sides + 1) + k, q = p + sides + 1;
      idx.push(p, q, p + 1, p + 1, q, q + 1);
    }
  return { pos, nrm, idx };
}
/** Tubes into one geometry. */
function tubesGeometry(list) {
  const pos = [], nrm = [], idx = [];
  for (const T of list) {
    const o = pos.length / 3;
    pos.push(...T.pos);
    nrm.push(...T.nrm);
    for (const i of T.idx) idx.push(i + o);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

/**
 * A pupil's lens (WP-ANIMALHEADS2): a flat disc hw wide and hh high (half sizes), d deep, its outline a superellipse of
 * power n (2 an ellipse: a cat's slit, a round one; more a goat's or a horse's bar, its ends rounded, its sides straight).
 */
function pupilLens(hw, hh, d, n = 2) {
  const g = new THREE.SphereGeometry(1, 16, 10);
  const P = g.attributes.position;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), q = Math.hypot(x, y);
    let k = 1;
    if (n !== 2 && q > 1e-6) {
      const c = Math.abs(x / q), s = Math.abs(y / q);
      k = Math.pow(Math.pow(c, n) + Math.pow(s, n), -1 / n);
    }
    P.setXYZ(i, x * k * hw, y * k * hh, P.getZ(i) * d);
  }
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}
/**
 * A pupil's shape by the species' eye rules (r the eye's radius, rl the limbus's): its kind ('slit' upright, 'round', 'bar'
 * lying), half sizes, outline power n, the largest scale its width may reach (eye.max of the limbus) and, a bar, how much
 * longer it grows as it opens (along).
 */
function pupilShape(R, r, rl) {
  const kind = R.pupil === 'round' || R.pupil === 'bar' ? R.pupil : 'slit';
  // (WP-ANIMALEYES: none named, the limbus: a cat's slit opened by the dark and fright no wider than its iris)
  const lim = (R.max ?? 1) * rl;
  if (kind === 'round') return { kind, hw: R.w * r, hh: R.w * r, n: 2, max: lim / (R.w * r), along: 0 };
  if (kind === 'bar') return { kind, hw: R.w * rl, hh: R.h * rl, n: R.square ?? 4, max: lim / (R.h * rl), along: R.along ?? 0.1 };
  return { kind, hw: R.w * r, hh: R.h * rl, n: R.square ?? 2, max: lim / (R.w * r), along: 0 };
}
/* ─────────── the close parts on the figure's surface (WP-ANIMALEYES) ─────────── */

/**
 * The triangles (9 floats each) of meshes in a frame (to: that frame's world matrix inverted), those with a corner or their
 * middle within reach of p (in that frame). → Float32Array
 */
function trisNear(meshes, to, p, reach) {
  const out = [], M = new THREE.Matrix4(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), m = new THREE.Vector3();
  const r2 = reach * reach;
  for (const o of meshes) {
    const P = o.geometry?.attributes?.position;
    if (!P) continue;
    M.multiplyMatrices(to, o.matrixWorld);
    const I = o.geometry.index?.array, n = I ? I.length : P.count;
    for (let t = 0; t + 2 < n; t += 3) {
      a.fromBufferAttribute(P, I ? I[t] : t).applyMatrix4(M);
      b.fromBufferAttribute(P, I ? I[t + 1] : t + 1).applyMatrix4(M);
      c.fromBufferAttribute(P, I ? I[t + 2] : t + 2).applyMatrix4(M);
      m.copy(a).add(b).add(c).multiplyScalar(1 / 3);
      if (a.distanceToSquared(p) < r2 || b.distanceToSquared(p) < r2 || c.distanceToSquared(p) < r2 || m.distanceToSquared(p) < r2) out.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    }
  }
  return Float32Array.from(out);
}
const _ray = new THREE.Ray(), _ta = new THREE.Vector3(), _tb = new THREE.Vector3(), _tc = new THREE.Vector3(), _th = new THREE.Vector3();
/**
 * How far out along axis (unit) from c a surface (tris: trisNear's) lies: rays down the axis at c and at ring round it
 * (rays of them), each its outermost hit within [-r, r] of c (a surface past the ball's front is another part's). → the
 * middle's and the ring's mean ({ mid, ring }; -Infinity: none hit), the ring's rays each its own (each, -Infinity a miss).
 */
export function surfaceOut(T, c, axis, r, ring, rays) {
  const u = new THREE.Vector3().crossVectors(axis, Math.abs(axis.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)).normalize();
  const w = new THREE.Vector3().crossVectors(axis, u);
  const each = [];
  for (let k = -1; k < rays; k++) {
    let best = -Infinity;
    const an = (k / rays) * Math.PI * 2;
    _ray.origin.copy(c);
    if (k >= 0) _ray.origin.addScaledVector(u, Math.cos(an) * ring).addScaledVector(w, Math.sin(an) * ring);
    _ray.origin.addScaledVector(axis, 2 * r);
    _ray.direction.copy(axis).negate();
    for (let i = 0; i + 8 < T.length; i += 9) {
      _ta.set(T[i], T[i + 1], T[i + 2]);
      _tb.set(T[i + 3], T[i + 4], T[i + 5]);
      _tc.set(T[i + 6], T[i + 7], T[i + 8]);
      if (!_ray.intersectTriangle(_ta, _tb, _tc, false, _th)) continue;
      const t = 2 * r - _th.distanceTo(_ray.origin);
      if (t <= r && t >= -r && t > best) best = t;
    }
    each.push(best);
  }
  const hit = each.slice(1).filter(Number.isFinite);
  return { mid: each[0], ring: hit.length ? hit.reduce((a, b) => a + b, 0) / hit.length : -Infinity, each: each.slice(1) };
}
/**
 * How far a close eye moves out along its axis so its iris lies before the surface (CREATURE_FACE.fit: eyeClear, eyeRing,
 * eyeRays, eyeMost): T the surface's triangles and c its middle in one frame, r its radius, ball its eyeBall. The surface
 * at the iris's middle, or round it on average where that lies further out (a head's side oblique to an eye looking
 * ahead, a cat's: the iris's inner edge under the skin there, as the figure's own ball is). → ≥ 0
 */
export function eyeOut(T, c, axis, r, ball) {
  const G = RULES.fit ?? {};
  if (!T?.length) return 0;
  const S = surfaceOut(T, c, axis, r, (G.eyeRing ?? 0.9) * ball.rLimb, G.eyeRays ?? 8);
  const s = Math.max(S.mid, S.ring);
  if (!Number.isFinite(s)) return 0;
  return clamp(s + (G.eyeClear ?? 0.05) * r - ball.zIris, 0, (G.eyeMost ?? 0.6) * r);
}
/** The meshes of a figure's head (its own surface: fur, feathers, plain parts) but those of skip. */
function headMeshes(F, skip) {
  const out = [];
  (F.head?.isObject3D ? F.head : F.root).traverse((o) => {
    if (o.isMesh && !o.isSkinnedMesh && !skip.has(o) && !F.faceParts?.has(o)) out.push(o);
  });
  return out;
}

/** An eye's turn from looking straight ahead: aim [out, up] (rad), out to its own side (s ±1). */
const eyeTurn = (aim, s) => new THREE.Quaternion().setFromEuler(new THREE.Euler(-(aim?.[1] ?? 0), s * (aim?.[0] ?? 0), 0, 'YXZ'));
/** The eyes of a figure: its own (F.eyes), else (a squirrel's, a rabbit's, a mouse's) the two glowing plain balls of its head. */
function eyesOf(F) {
  const own = (F.eyes ?? []).filter((e) => e?.isMesh);
  if (own.length) return own;
  const out = [];
  (F.head?.isObject3D ? F.head : F.root).traverse((o) => {
    const m = o.material;
    if (o.isMesh && !o.isInstancedMesh && !Array.isArray(m) && !m?.userData?.fur && (m?.emissiveIntensity ?? 0) > 0 && m.emissive && m.emissive.r + m.emissive.g + m.emissive.b > 0) out.push(o);
  });
  if (out.length === 2) return out;
  // (WP-ANIMALHEADS3: none glowing, a songbird's black ones: the larger of a mirrored pair of plain balls with a smaller pair by them)
  return pairedEyes(F)?.eyes ?? [];
}
/**
 * The plain round meshes of a figure's head (not fur, not feathers), their middles and radii in the head's frame, and
 * its mirrored pairs; the eyes the larger of a pair beside which a smaller pair sits (a bird's pupils on its eyes).
 * → { eyes, pupils } or null.
 */
function pairedEyes(F) {
  const head = F.head?.isObject3D ? F.head : null;
  if (!head) return null;
  head.updateMatrixWorld(true);
  const hi = new THREE.Matrix4().copy(head.matrixWorld).invert(), rel = new THREE.Matrix4();
  const balls = [];
  head.traverse((o) => {
    const m = o.material;
    if (!o.isMesh || o.isInstancedMesh || Array.isArray(m) || m?.userData?.fur || m?.userData?.feather) return;
    const E = ellipsoidOf(o.geometry, 0.08);
    if (!E || Math.min(E.h.x, E.h.y, E.h.z) < 0.6 * Math.max(E.h.x, E.h.y, E.h.z)) return;
    rel.multiplyMatrices(hi, o.matrixWorld);
    const c = E.c.clone().applyMatrix4(rel), s = new THREE.Vector3().setFromMatrixScale(rel);
    balls.push({ o, c, r: Math.max(E.h.x * s.x, E.h.y * s.y, E.h.z * s.z) });
  });
  const pairs = [];
  for (const a of balls)
    if (a.c.x > 1e-5)
      for (const b of balls) {
        const tol = a.r * 0.25;
        if (b !== a && Math.abs(a.c.x + b.c.x) < tol && Math.abs(a.c.y - b.c.y) < tol && Math.abs(a.c.z - b.c.z) < tol && Math.abs(a.r - b.r) < tol) pairs.push([b, a]);
      }
  for (const P of pairs.sort((p, q) => q[0].r - p[0].r)) {
    const small = pairs.find((Q) => Q !== P && Q[0].r < P[0].r && Q[0].c.distanceTo(P[0].c) < P[0].r * 1.3);
    if (small) return { eyes: P.map((x) => x.o), pupils: small.map((x) => x.o) };
  }
  return null;
}

/**
 * A pupil's scale for its width (WP-ANIMALHEADS2; wide: × its base width, by the light and the mood), shut: the eye
 * closed. By its kind (the species' eye.pupil): a slit wider, a round one larger, a bar taller (and a little longer);
 * never past the iris (eye.max of the limbus). A pupil the face does not know: its width × wide (as before).
 */
export function pupilScale(F, p, wide = 1, shut = false) {
  const P = F?.face?.pupilOf?.get(p);
  if (!P) return p.scale.set(wide, shut ? 0.01 : 1, 1);
  const s = Math.max(0.05, Math.min(wide, P.max));
  if (P.kind === 'round') return p.scale.set(s, shut ? 0.01 : s, 1);
  if (P.kind === 'bar') return p.scale.set(1 + (s - 1) * P.along, shut ? 0.01 : s, 1);
  return p.scale.set(s, shut ? 0.01 : 1, 1);
}

/**
 * The whiskers' tubes (rows on the pads: R.whiskers), at(u) the surface at a unit direction (x to its left), hw the
 * muzzle's half width, c its middle (WP-ANIMALHEADS2: normal, how far each leans out from it rather than to its side: a
 * horse's muzzle hairs). → BufferGeometry
 */
function whiskersGeometry(W, at, hw, c) {
  const n = W.segments ?? 8, tubes = [];
  W.rows.forEach(([ux, uy, count], row) => {
    for (const s of [-1, 1])
      for (let k = 0; k < count; k++) {
        const u = new THREE.Vector3(s * ux, uy, 0);
        u.z = Math.sqrt(Math.max(0.05, 1 - u.x * u.x - u.y * u.y));
        const root = at(u.clone().add(new THREE.Vector3(0, (k - (count - 1) / 2) * 0.05, 0)).normalize());
        // (out to its side, fanned up and down by its place in the row, a little forward)
        const el = (W.lift ?? 0) * (1 - row) + (k - (count - 1) / 2) * W.spread;
        const dir = new THREE.Vector3(s * Math.cos(el), Math.sin(el), 0.35).normalize();
        if (W.normal) dir.lerp(root.clone().sub(c).normalize(), W.normal).normalize();
        const L = W.len * hw * (1 - 0.12 * row);
        const pts = [], rad = [];
        for (let j = 0; j <= n; j++) {
          const t = j / n;
          pts.push(root.clone().addScaledVector(dir, L * t).add(new THREE.Vector3(0, -W.droop * L * t * t, -W.sweep * L * t * t)));
          rad.push(W.r * hw * (1 - (1 - W.tip) * t));
        }
        tubes.push(tube(pts, rad, 4));
      }
  });
  return tubesGeometry(tubes);
}

/**
 * A creature's brow whiskers over one eye (WP-ANIMALFACE2; the supraorbital vibrissae of the cats, the dogs, the fox, the
 * rabbit and the rodents: R.browWhiskers), drawn as its muzzle's whiskers (tapered tubes, their colour): B.count hairs in a
 * row along the brow (B.row × r apart), each out of the head's surface at the brow's height (B.at[1] × r over the eye's
 * middle), where a ray out to the side and forward (B.at[0], B.at[2]) meets it (T: trisNear's triangles in the eye's frame;
 * none met or none given: B.reach × r out; a figure's eye ball bulges out of its head, so the skin straight over its middle
 * lies inside the ball), sunk B.sink;
 * each B.len × r long (the outer ones B.shorter less), leaning B.dir (out, up, forward), fanned B.spread along the row,
 * arched back (B.arch) and drooping (B.droop) towards its tip, B.r × r thick tapering to B.tip of it. c the eye's middle
 * and r its radius, s its side (±1), U up and Fw forward (unit) in that frame. → BufferGeometry in that frame
 */
export function browWhiskersGeometry(B, T, c, r, s, U, Fw) {
  const out = new THREE.Vector3().crossVectors(U, Fw).normalize().multiplyScalar(s);
  const n = B.count ?? 4, seg = B.segments ?? 6, at = B.at ?? [0.3, 1, 0.2], D = B.dir ?? [0.5, 0.8, -0.1], tubes = [];
  const half = Math.max(1, (n - 1) / 2);
  for (let k = 0; k < n; k++) {
    const m = k - (n - 1) / 2;
    const p0 = c.clone().addScaledVector(U, at[1] * r).addScaledVector(Fw, m * (B.row ?? 0.3) * r);
    const d0 = new THREE.Vector3().addScaledVector(out, at[0]).addScaledVector(Fw, at[2]).normalize();
    let h = T?.length ? surfaceOut(T, p0, d0, 2.5 * r, 0, 0).mid : -Infinity;
    if (!Number.isFinite(h)) h = (B.reach ?? 1.3) * r;
    const root = p0.addScaledVector(d0, h - (B.sink ?? 0.05) * r);
    const dir = new THREE.Vector3().addScaledVector(out, D[0]).addScaledVector(U, D[1]).addScaledVector(Fw, D[2] + m * (B.spread ?? 0.2)).normalize();
    const L = (B.len ?? 4) * r * (1 - ((B.shorter ?? 0.15) * Math.abs(m)) / half);
    const pts = [], rad = [];
    for (let j = 0; j <= seg; j++) {
      const t = j / seg;
      pts.push(root.clone().addScaledVector(dir, L * t).addScaledVector(Fw, -(B.arch ?? 0.2) * L * t * t).addScaledVector(U, -(B.droop ?? 0.05) * L * t * t));
      rad.push((B.r ?? 0.014) * r * (1 - (1 - (B.tip ?? 0.15)) * t));
    }
    tubes.push(tube(pts, rad, 4));
  }
  return tubesGeometry(tubes);
}
/** The brow whiskers' part (WP-ANIMALFACE2): the muzzle whiskers' colour, drawn to browWhiskers.lodMax only (its own draw). */
function browPart(F, g, R, parent) {
  const W = R.whiskers, lod = R.browWhiskers.lodMax ?? 0;
  const m = closePart(F, new THREE.Mesh(g, faceMat(W.colour ?? [0.82, 0.8, 0.76], W.rough ?? 0.35, lod)), parent);
  m.name = 'browWhiskers';
  m.userData.faceLod = lod;
  return m;
}

/** A close part: its own draw merged, hidden past the close rungs (no shadow of its own). */
function closePart(F, mesh, parent) {
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  parent.add(mesh);
  F.faceParts.add(mesh);
  F.face.extras.push(mesh);
  return mesh;
}

/* ───────────────────────── the close face (after noseLeather) ───────────────────────── */

/** The nose, the eyes and pupils, the whiskers, the lips and the ears' inner fur (see the head of this file). → bool */
export function closeCreatureFace(F, species) {
  const R = faceRules(species);
  if (!R || !F?.root) return false;
  F.root.updateMatrixWorld(true);
  F.faceParts ??= new Set();
  F.face = { species, on: null, eyes: [], extras: [], twins: [], wide: 1, wideTo: 1, lt: 0 };
  F.pupilWide = 1;
  // the nose: its leather's shape (its far twin keeps the plain ball)
  const nose = F.nose;
  const NE = nose && R.nose ? ellipsoidOf(nose.geometry) : null;
  if (NE) {
    const g = unitSphere(R.nose.segments ?? [24, 16]);
    const P = g.attributes.position, r = Math.max(NE.h.x, NE.h.y, NE.h.z);
    for (let i = 0; i < P.count; i++) {
      const w = noseAt(_v.fromBufferAttribute(P, i), R.nose);
      P.setXYZ(i, NE.c.x + w.x * r, NE.c.y + w.y * r, NE.c.z + w.z * r);
    }
    weldNormals(g);
    g.computeBoundingSphere();
    // (its far twin, render/noseLeather.js, keeps the old ball: its own geometry)
    nose.geometry = g;
    // the nostrils: a dark lens in each, in its push
    const Nn = R.nose.nostril;
    if (Nn) {
      // (the lips' material where the rules give the same colour: one draw)
      const dark = faceMat(R.nose.dark ?? [0.02, 0.01, 0.01], R.nose.darkRough ?? 0.6);
      for (const s of [-1, 1]) {
        const u = _v.set(s * Nn.at[0], Nn.at[1], Math.sqrt(Math.max(0.05, 1 - Nn.at[0] ** 2 - Nn.at[1] ** 2)));
        const w = noseAt(u, R.nose);
        const m = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), dark);
        m.name = 'nostril';
        m.position.set(NE.c.x + w.x * r, NE.c.y + w.y * r, NE.c.z + (w.z - Nn.deep * 0.5) * r);
        m.scale.set(Nn.r[0] * r * 0.7, Nn.r[1] * r * 0.8, Nn.deep * r);
        m.rotation.z = s * Nn.turn;
        closePart(F, m, nose);
      }
    }
  }
  // the eyes: the iris set back under a cornea; the pupils a lens on it
  F.face.pupilOf = new Map();
  // (WP-ANIMALHEADS3: a bird's pupils its figure's dark balls on its eyes (eye.findPupils), not posed by it: their width the light's)
  const found = R.eye?.findPupils && !F.pupils?.length ? pairedEyes(F)?.pupils ?? [] : null;
  const pupilsOf = found ?? F.pupils ?? [];
  const eyes = R.eye ? eyesOf(F) : [];
  // (WP-ANIMALEYES: the head's own surface round the eyes: not the eyes, their pupils, the close parts)
  const skip = new Set(pupilsOf);
  for (const e of eyes) e.traverse((o) => skip.add(o));
  const surface = eyes.length ? headMeshes(F, skip) : [];
  for (const e of eyes) {
    const E = ellipsoidOf(e.geometry, 0.05);
    if (!E) continue;
    const r = Math.max(E.h.x, E.h.y, E.h.z);
    const ball = eyeBall(r, R.eye);
    // (WP-ANIMALHEADS2: turned out to its side and up by the species' aim: a rabbit's, a mouse's eyes on the sides of its head)
    const q = eyeTurn(R.eye.aim, Math.sign(e.position.x + E.c.x) || 1);
    const axis = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    // (WP-ANIMALEYES: its iris before the head's skin: the figure's ball sunk in its head shows a cap about as wide as the
    // limbus, so the iris set back under it lay behind the skin, the fur over it; the close eye moved out along its axis)
    e.updateMatrixWorld(true);
    const near = trisNear(surface, new THREE.Matrix4().copy(e.matrixWorld).invert(), E.c, 3 * r);
    const out = eyeOut(near, E.c, axis, r, ball);
    const C = E.c.clone().addScaledVector(axis, out);
    ball.geo.applyQuaternion(q).translate(C.x, C.y, C.z);
    const farGeo = e.geometry, farMat = e.material;
    // (its iris's colour: the species' where it names one (a dog's eyes, a squirrel's, drawn dark balls far off), else the figure's)
    const colour = R.eye.colour ?? (farMat.color ? [farMat.color.r, farMat.color.g, farMat.color.b] : [0.3, 0.4, 0.1]);
    const closeMat = irisMat(colour, R.eye);
    e.geometry = ball.geo;
    e.material = closeMat;
    F.faceParts.add(e);
    // (its plain twin: the figure's own ball, drawn past the close rungs; invisible but merged)
    const twin = new THREE.Mesh(farGeo, farMat);
    twin.name = 'eyeFar';
    twin.visible = false;
    e.add(twin);
    F.face.twins.push(twin);
    const cornea = closePart(F, new THREE.Mesh(corneaDome(r, ball.rLimb, ball.zLimb, R.eye), corneaMat(R.eye.cornea?.rough ?? 0.03)), e);
    cornea.name = 'cornea';
    cornea.position.copy(C);
    cornea.quaternion.copy(q);
    cornea.renderOrder = 1;
    // (its pupil: the nearest of the figure's, a child of the eye now so it closes with it; none (a dog's, a squirrel's):
    // one made, drawn at the close rungs only, its width by the light: creatureFaceLight)
    let pupil = null, best = Infinity, made = false;
    const ec = e.localToWorld(E.c.clone());
    for (const p of pupilsOf) {
      const d = p.getWorldPosition(_v).distanceTo(ec);
      if (d < best && d < r * 3) (best = d), (pupil = p);
    }
    if (!pupil?.isMesh) {
      pupil = new THREE.Mesh(new THREE.BufferGeometry(), faceMat(R.eye.dark ?? [0.008, 0.006, 0.006], R.eye.darkRough ?? 0.3));
      pupil.name = 'pupil';
      closePart(F, pupil, e);
      made = true;
    }
    const rec = { mesh: e, farGeo, farMat, closeGeo: ball.geo, closeMat, twin, cornea, axis, pupil: null, pupilFar: null, pupilClose: null, made, lit: !!found, c: C, r, rLimb: ball.rLimb, out };
    if (pupil?.isMesh) {
      if (!made) e.attach(pupil);
      const P = pupilShape(R.eye, r, ball.rLimb);
      const old = pupil.geometry;
      pupil.geometry = pupilLens(P.hw, P.hh, Math.max(r * 0.03, 1e-4), P.n);
      old.dispose?.();
      F.face.pupilOf.set(pupil, P);
      rec.pupil = pupil;
      const on = C.clone().addScaledVector(axis, ball.zIris + r * 0.03);
      rec.pupilFar = made ? on : pupil.position.clone();
      rec.pupilClose = R.eye.aim ? on : new THREE.Vector3(rec.pupilFar.x, rec.pupilFar.y, C.z + ball.zIris + r * 0.03);
      if (made || R.eye.aim) pupil.quaternion.copy(q);
    }
    // (WP-ANIMALHEADS3: a bird's eye ring round it, its nictitating membrane at its front corner)
    rec.membrane = eyeRims(F, R.eye, e, C, q, r, ball);
    // (WP-ANIMALFACE2: its brow whiskers over it, out of the head's surface found round it, closest rung only)
    if (R.browWhiskers && R.whiskers && e.parent) {
      e.updateMatrix();
      const qi = e.quaternion.clone().invert();
      const g = browWhiskersGeometry(R.browWhiskers, near, E.c, r, Math.sign(e.position.x + E.c.x) || 1, new THREE.Vector3(0, 1, 0).applyQuaternion(qi), new THREE.Vector3(0, 0, 1).applyQuaternion(qi));
      g.applyMatrix4(e.matrix);
      browPart(F, g, R, e.parent);
    }
    F.face.eyes.push(rec);
  }
  // the whiskers and the lips on the muzzle (its pads' shape: shapeCreatureFace)
  const MZ = F.faceMuzzle;
  if (MZ && (R.whiskers || R.lips)) {
    const { mesh, E } = MZ;
    const parent = mesh.parent ?? F.head;
    _m.copy(parent.matrixWorld).invert().multiply(mesh.matrixWorld);
    // (its surface: the muzzle's shape on its ellipsoid, else as the part is: shapeCreatureFace F.faceMuzzle.at)
    const at = (u) => MZ.at(u).applyMatrix4(_m);
    const hw = E.h.x;
    if (R.whiskers) {
      const m = new THREE.Mesh(whiskersGeometry(R.whiskers, at, hw, new THREE.Vector3(E.c.x, E.c.y, E.c.z).applyMatrix4(_m)), faceMat(R.whiskers.colour, R.whiskers.rough));
      m.name = 'whiskers';
      closePart(F, m, parent);
    }
    if (R.lips) {
      const Lp = R.lips, tubes = [], n = 10;
      const lift = (u) => at(u).add(_v.copy(at(u)).sub(new THREE.Vector3(E.c.x, E.c.y, E.c.z).applyMatrix4(_m)).normalize().multiplyScalar(Lp.lift * hw));
      const P0 = R.muzzle?.philtrum?.y ?? [-0.7, 0.3];
      // (down the philtrum from under the nose, then out under each pad to the mouth's corner)
      const line = (fn) => {
        const pts = [], rad = [];
        for (let j = 0; j <= n; j++) {
          const u = fn(j / n);
          u.z = Math.sqrt(Math.max(0.02, 1 - u.x * u.x - u.y * u.y));
          pts.push(lift(u.normalize()));
          rad.push(Lp.r * hw * (1 - 0.5 * ss(0.7, 1, j / n)));
        }
        tubes.push(tube(pts, rad, 4));
      };
      line((t) => new THREE.Vector3(0, P0[1] - 0.15 + (P0[0] - P0[1] + 0.15) * t, 0));
      for (const s of [-1, 1]) line((t) => new THREE.Vector3(s * Lp.width * t, P0[0] - Lp.drop * Math.sin((t * Math.PI) / 2) + 0.08 * Math.sin(t * Math.PI), 0));
      const m = new THREE.Mesh(tubesGeometry(tubes), faceMat(Lp.colour, Lp.rough));
      m.name = 'lips';
      closePart(F, m, parent);
    }
  }
  // (WP-ANIMALHEADS3: a bird's beak, its nares and cere; a bird of prey's brow ridge over its eyes)
  if (R.beak) birdBeak(F, R.beak);
  if (R.brow) birdBrows(F, R.brow);
  // the ears' inner fur longer (after shortFaceFur, which set aFurK)
  if (R.ears?.len) for (const o of earsOf(F)) {
    const A = o.geometry.attributes.aFurPart, K = o.geometry.attributes.aFurK;
    if (!A || !K) continue;
    for (let i = 0; i < A.count; i++) if (A.getX(i) === 6) K.setX(i, K.getX(i) * R.ears.len);
    K.needsUpdate = true;
  }
  F.face.rules = R;
  creatureFaceLod(F, 0);
  return true;
}

/**
 * The close face or the plain one by the rung (faceAt). Merged (F.faceDraws: the close parts' own draws) those draws shown or
 * hidden, the eyes' twins' bones at nothing or their scale; not merged the eyes' geometry and material swapped and the close
 * parts shown or hidden. The pupils on the iris or on the ball. → whether the close face is drawn now.
 */
export function creatureFaceLod(F, rung = 0) {
  const X = F?.face;
  if (!X) return false;
  const on = faceAt(rung);
  // (WP-ANIMALFACE2: a part closer than the close face's, the brow whiskers: shown to its own rung, userData.faceLod)
  const r = rung ?? 0, fine = (o) => o.userData?.faceLod == null || r <= o.userData.faceLod;
  if (X.on === on && X.rung === r) return on;
  const was = X.on;
  X.on = on;
  X.rung = r;
  if (F.faceDraws) {
    for (const m of F.faceDraws) m.visible = on && fine(m.material);
    for (const t of X.twins) t.scale.setScalar(on ? 0 : 1);
  } else {
    if (was !== on) for (const e of X.eyes) if (e.farGeo) (e.mesh.geometry = on ? e.closeGeo : e.farGeo), (e.mesh.material = on ? e.closeMat : e.farMat);
    for (const o of X.extras) o.visible = on && fine(o);
  }
  // (WP-ANIMALHEADS2: a skinned beast's plain eyes and nostrils on bones of their own, at nothing close up: beastFaceTemplate)
  for (const b of X.hide ?? []) b.scale.setScalar(on ? 0 : 1);
  for (const e of X.eyes) if (e.pupil) e.pupil.position.copy(on ? e.pupilClose : e.pupilFar);
  return on;
}

/** The scene an object is in (its top parent, a Scene), or null. */
const sceneOf = (o) => {
  let s = o;
  while (s?.parent) s = s.parent;
  return s?.isScene ? s : null;
};
const _p = new THREE.Vector3(), _n = new THREE.Vector3(), _q = new THREE.Quaternion();
/**
 * The pupils' width by the light at the eyes (every light.every s, while the close face is drawn): the lux there (the
 * people's operator/eyeAim.js eyeLuxAt, facing the head's front) → the people's pupil diameter (operator/eyeLife.js pupilMm,
 * its min..max) → the species' widths (light.wide: bright, dark), eased by light.tau. F.pupilWide: × the pupils' width the
 * pose gives (render/animals.js poseCatMood). → its width now.
 */
export function creatureFaceLight(F, dt = 0, scene = null) {
  const X = F?.face, L = X?.rules?.eye?.light;
  if (!X || !L || !X.on || !X.eyes.length) return F?.pupilWide ?? 1;
  X.lt -= dt;
  if (X.lt <= 0) {
    X.lt = L.every ?? 0.25;
    const sc = scene ?? sceneOf(F.root);
    if (sc) {
      // (both pupils as the brighter eye's light asks: an eye on each side of a horse's head, one in the sun)
      let lux = 0;
      for (const E of X.eyes) {
        E.mesh.getWorldPosition(_p);
        _n.copy(E.axis ?? _n.set(0, 0, 1)).applyQuaternion(E.mesh.getWorldQuaternion(_q)).normalize();
        lux = Math.max(lux, eyeLuxAt(sc, _p, _n));
      }
      const P = EYE_RULES.pupil;
      const k = clamp((pupilMm(lux, P) - P.min) / Math.max(1e-3, P.max - P.min), 0, 1);
      X.wideTo = L.wide[0] + (L.wide[1] - L.wide[0]) * k;
    }
  }
  X.wide += (X.wideTo - X.wide) * (1 - Math.exp(-Math.max(0, dt) / Math.max(1e-3, L.tau ?? 0.6)));
  F.pupilWide = X.wide;
  // (the pupils the face made (no pose of the figure's turns them): their width now, WP-ANIMALHEADS2)
  // (WP-ANIMALHEADS3: and a bird's own, which its figure does not pose)
  // (WP-ANIMALFACE2: × the mood, creatureFaceMood)
  for (const e of X.eyes) if ((e.made || e.lit) && e.pupil) pupilScale(F, e.pupil, X.wide * (X.mood ?? 1), false);
  return X.wide;
}

/* ───────────────────────── the pupils by the mood (WP-ANIMALFACE2) ───────────────────────── */

const _mood = { fear: 0, alert: 0, anger: 0, joy: 0, rest: 0 };
/**
 * A creature's mood for its pupils: its own (sim/animalLife.js c.mood: the dogs, the cats, the fox), else (a hoofed beast,
 * a bird, a rabbit) read off what it does (CREATURE_FACE.mood.state): afraid fleeing or scared, alert, angry charging,
 * excited at a run, calm lying, sitting, grazing, at rest asleep. → { fear, alert, anger, joy, rest } (shared), or null
 */
export function moodOf(a) {
  if (!a) return null;
  if (a.mood) return a.mood;
  const S = RULES.mood?.state ?? {}, anim = a.anim ?? 'stand';
  _mood.fear = a.fear || a.scared || a.fleeing || anim === 'flee' ? S.fear ?? 0.85 : 0;
  _mood.alert = a.alert ? S.alert ?? 0.7 : (a.speed ?? 0) > (S.runSpeed ?? 5) ? S.run ?? 0.45 : 0;
  _mood.anger = a.charge ? S.charge ?? 0.8 : 0;
  _mood.joy = 0;
  _mood.rest = a.asleep ? 1 : (S.calm ?? []).includes(anim) ? S.rest ?? 0.6 : 0;
  return _mood;
}
/**
 * The pupils' width for a mood (× their width by the light), by the species' pupil (CREATURE_FACE.mood.pupil[slit | round
 * | bar], its eye.mood over it): fear, alertness, anger, joy widen them (the strongest of them), calm narrows them; within
 * [min, max]. A cat's slit opens to a disc in fright, a dog's round one less, a goat's or a horse's bar a little. R a
 * species' face rules (null: a slit's). → its factor (1: as the light asks)
 */
export function moodPupil(R, M) {
  if (!M) return 1;
  const E = R?.eye, kind = E?.pupil === 'round' || E?.pupil === 'bar' ? E.pupil : 'slit';
  const K = { ...(RULES.mood?.pupil?.[kind] ?? {}), ...(E?.mood ?? {}) };
  const up = Math.max((M.fear ?? 0) * (K.fear ?? 0), (M.alert ?? 0) * (K.alert ?? 0), (M.anger ?? 0) * (K.anger ?? 0), (M.joy ?? 0) * (K.joy ?? 0));
  return clamp(1 + up + (M.rest ?? 0) * (K.rest ?? 0), K.min ?? 0.5, K.max ?? 4.5);
}
/**
 * The made pupils' (and a bird's own) width by the mood while the close face is drawn: moodPupil of moodOf(a), eased by
 * CREATURE_FACE.mood.tau; read by creatureFaceLight (call it first). A figure posing its own pupils (the cat's,
 * render/animals.js poseCatMood) reads moodPupil itself. → the factor now
 */
export function creatureFaceMood(F, a, dt = 0) {
  const X = F?.face;
  if (!X?.rules?.eye) return 1;
  X.mood ??= 1;
  if (!X.on) return X.mood;
  const to = moodPupil(X.rules, moodOf(a));
  X.mood += (to - X.mood) * (1 - Math.exp(-Math.max(0, dt) / Math.max(1e-3, RULES.mood?.tau ?? 0.4)));
  return X.mood;
}

/* ───────────────────────── a bird's eyes and beak (WP-ANIMALHEADS3) ───────────────────────── */

/** A plain material seen through (a bird's nictitating membrane): a colour, its roughness, how opaque. Shared. */
function veilMat(colour, rough, opacity) {
  const k = `v|${colour.join(',')}|${rough}|${opacity}`;
  if (!MATS.has(k)) MATS.set(k, keep(new THREE.MeshStandardMaterial({ color: new THREE.Color(...colour), roughness: rough, transparent: true, opacity, depthWrite: false })));
  return MATS.get(k);
}
/** The head's forward (+z) in an eye's own frame (its mesh e, turned by q): which way its front corner lies. */
function forwardIn(F, e, q) {
  const head = F.head?.isObject3D ? F.head : F.root;
  const qe = e.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(head.getWorldQuaternion(new THREE.Quaternion()));
  return new THREE.Vector3(0, 0, 1).applyQuaternion(qe).applyQuaternion(q.clone().invert());
}
/**
 * A bird's eye ring and nictitating membrane (WP-ANIMALHEADS3; eye.ring, eye.membrane): the ring a tube round the
 * limbus (the lids' bare edge: a gull's red orbital ring, a chicken's red skin, else dark), the membrane a pale veil
 * over the cornea's front corner (towards the beak), its edge bowed. Both children of the eye, on its axis, close up only.
 */
function eyeRims(F, R, e, c, q, r, ball) {
  const rl = ball.rLimb, zl = ball.zLimb;
  if (R.ring) {
    const G = R.ring, rr = (G.r ?? 0.1) * r, k = 40, pts = [], rad = [];
    for (let j = 0; j <= k; j++) {
      const a = (j / k) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * (rl + rr * 0.5), Math.sin(a) * (rl + rr * 0.5), zl + (G.lift ?? 0) * r));
      rad.push(rr);
    }
    const m = closePart(F, new THREE.Mesh(tubesGeometry([tube(pts, rad, 6)]), faceMat(G.colour ?? [0.03, 0.03, 0.03], G.rough ?? 0.55)), e);
    m.name = 'eyeRing';
    m.position.copy(c);
    m.quaternion.copy(q);
  }
  if (R.membrane) {
    const M = R.membrane, f = forwardIn(F, e, q);
    const ang = Math.atan2(f.y, f.x);
    const nu = 6, nv = 12;
    // (WP-ANIMALFACE2: its shape by a closing t, so a blink sweeps it across: membraneFill)
    const S = { rl, zl, H: (R.dome ?? 0.5) * r, ang, x0: rl * (1 - 2 * (M.share ?? 0.25)), bow: M.bow ?? 0.3, lift: (M.lift ?? 0.02) * r, reach: M.blink?.reach ?? 0.92, nu, nv };
    const pos = new Array((nu + 1) * (nv + 1) * 3).fill(0), idx = [];
    membraneFill(S, 0, pos, null);
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = j * (nu + 1) + i, b = a + nu + 1;
        idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    // (facing out of the eye whichever way its triangles wind)
    const N = g.attributes.normal;
    if (N.getZ(Math.floor(N.count / 2)) < 0) for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    g.setIndex(idx);
    g.computeVertexNormals();
    // (its bounds the whole cornea's: it sweeps over it as it blinks)
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, zl), Math.hypot(rl, S.H + S.lift) * 1.05);
    const m = closePart(F, new THREE.Mesh(g, veilMat(M.colour ?? [0.62, 0.64, 0.68], M.rough ?? 0.25, M.opacity ?? 0.4)), e);
    m.name = 'membrane';
    m.position.copy(c);
    m.quaternion.copy(q);
    m.renderOrder = 2;
    return { mesh: m, S, t: 0 };
  }
  return null;
}
/**
 * A bird's nictitating membrane at a closing t (WP-ANIMALFACE2; 0 at rest, folded in the eye's front corner as built; 1
 * swept across the cornea to its back edge, its edge bowed as at rest): each row's leading edge from where it rests to
 * across, its points spread from it to the limbus, on the cornea's dome (S: eyeRims' rl, zl, H, ang, x0, bow, lift, reach,
 * nu, nv). Its places (and, nrm given, its normals: the dome's, out of the eye) into pos and nrm from float o.
 */
export function membraneFill(S, t, pos, nrm, o = 0) {
  const { rl, zl, H, ang, x0, bow, lift, reach, nu, nv } = S;
  const ca = Math.cos(ang), sa = Math.sin(ang);
  let k = o;
  for (let j = 0; j <= nv; j++) {
    const v = (j / nv) * 2 - 1, y = v * rl * 0.98, xm = Math.sqrt(Math.max(0, rl * rl - y * y));
    const rest = Math.min(xm, x0 + bow * rl * v * v), shut = Math.min(xm, -xm * reach + bow * rl * v * v);
    const xa = rest + (shut - rest) * t;
    for (let i = 0; i <= nu; i++) {
      const x = xa + ((xm - xa) * i) / nu, qq = Math.min(rl, Math.hypot(x, y));
      const h = H * Math.sqrt(Math.max(0, 1 - (qq / rl) ** 2));
      pos[k] = x * ca - y * sa;
      pos[k + 1] = x * sa + y * ca;
      pos[k + 2] = zl + h + lift;
      if (nrm) {
        const nx = x / (rl * rl), ny = y / (rl * rl), nz = h / (H * H || 1e-9), l = Math.hypot(nx, ny, nz) || 1;
        nrm[k] = (nx * ca - ny * sa) / l;
        nrm[k + 1] = (nx * sa + ny * ca) / l;
        nrm[k + 2] = nz / l;
      }
      k += 3;
    }
  }
  return k;
}
/** A membrane's shape at t written where it is drawn: its own geometry, or its share of the merged face draw (F.faceMerged). */
function membraneWrite(F, Mb, t) {
  const at = F.faceMerged?.get(Mb.mesh);
  const g = at ? at.mesh.geometry : Mb.mesh.geometry;
  const P = g.attributes.position, N = g.attributes.normal;
  if (!P || !N) return;
  membraneFill(Mb.S, t, P.array, N.array, (at ? at.v0 : 0) * 3);
  P.needsUpdate = N.needsUpdate = true;
  Mb.t = t;
}
/**
 * A bird's blink (WP-ANIMALFACE2; eye.membrane.blink: every [min, max] s, dur s, hold): its nictitating membrane swept
 * across both eyes from their front corners and back, while its close face is drawn (detail by distance); asleep or dead
 * at rest. → its closing now (0..1)
 */
export function creatureFaceBlink(F, dt = 0, a = null) {
  const X = F?.face, B = X?.rules?.eye?.membrane?.blink;
  if (!X || !B || !X.on) return 0;
  const every = B.every ?? [2, 6];
  const wait = () => every[0] + (every[1] - every[0]) * hashS((X.bn = (X.bn ?? 0) + 1) * 7.31 + (a?.seed ?? 0) * 13);
  X.bt ??= wait();
  X.bp ??= -1;
  let t = 0;
  if (a?.asleep || a?.dead) X.bp = -1;
  else if (X.bp < 0) {
    X.bt -= Math.max(0, dt);
    if (X.bt <= 0) X.bp = 0;
  } else {
    X.bp += Math.max(0, dt) / Math.max(1e-3, B.dur ?? 0.3);
    if (X.bp >= 1) (X.bp = -1), (X.bt = wait());
    else t = Math.min(1, Math.sin(Math.PI * X.bp) * (B.hold ?? 1.3));
  }
  for (const E of X.eyes) if (E.membrane && E.membrane.t !== t) membraneWrite(F, E.membrane, t);
  return t;
}

/** A part's geometry in the head's frame (F.head), and its box's middle and half sizes there. */
function inHead(F, o) {
  const head = F.head?.isObject3D ? F.head : F.root;
  head.updateMatrixWorld(true);
  const rel = new THREE.Matrix4().copy(head.matrixWorld).invert().multiply(o.matrixWorld);
  const g = o.geometry.clone().applyMatrix4(rel);
  g.computeBoundingBox();
  return { g, E: { c: g.boundingBox.getCenter(new THREE.Vector3()), h: g.boundingBox.getSize(new THREE.Vector3()).multiplyScalar(0.5) }, head };
}
/**
 * A bird's beak: the plain part in the head's middle, longest along it (not a comb's blade, a wattle, an eagle's hook); as
 * long as it is wide will do (WP-ANIMALEYES: an owl's short hooked cone, not the tiny hook at its tip).
 */
function beakOf(F) {
  const head = F.head?.isObject3D ? F.head : null;
  let best = null, bz = 0;
  head?.traverse((o) => {
    const m = o.material;
    if (!o.isMesh || Array.isArray(m) || m?.userData?.feather || m?.userData?.fur || (F.face?.eyes ?? []).some((e) => e.mesh === o)) return;
    const { g, E } = inHead(F, o);
    g.dispose();
    if (Math.abs(E.c.x) < E.h.x * 0.2 && E.h.z > 0.95 * E.h.x && E.c.z > 0 && E.h.z > bz) (bz = E.h.z), (best = o);
  });
  return best;
}
/**
 * Its nares (beak.nares: a dark slit each side near its base, at at (its box's units from its middle, x mirrored, z
 * back to its base), slit [high, long] × its half width, turn, depth, lift) and its cere (beak.cere: a soft band over its
 * base, a hawk's yellow, a pigeon's white wattle: len its share of the beak, thick × its half width, colour, rough). On
 * the head, close up only.
 */
function birdBeak(F, B) {
  const beak = beakOf(F);
  if (!beak) return;
  const { g, E, head } = inHead(F, beak);
  const toHead = new THREE.Matrix4().copy(head.matrixWorld).invert();
  // (WP-ANIMALEYES: the beak's surface as it is, by slices across it: at z (its frame, the head's) and a turn a round its
  // middle line, its outermost point (a low cone's points, an eagle's two rings, are no ellipsoid: the cere and nares
  // seen from its box's middle stood out of the head's sides); none hit: the middle line)
  const BT = trisNear([beak], toHead, E.c, 3 * Math.max(E.h.x, E.h.y, E.h.z)), reach = 3 * Math.max(E.h.x, E.h.y);
  const slice = (z, a) => {
    const d = new THREE.Vector3(Math.cos(a), Math.sin(a), 0), at = new THREE.Vector3(E.c.x, E.c.y, z);
    const s = surfaceOut(BT, at, d, reach, 0, 0).mid;
    return { p: at.addScaledVector(d, Number.isFinite(s) ? Math.max(0, s) : 0), n: d };
  };
  // (a beak's base sits in the head's feathers (an eagle's its first third): its cere and nares on the part out of them,
  // wOn(w) a place along the whole beak (-1 its base, 1 its tip) put on that part, the cere reaching fit.beakTuck back
  // under them, their sizes × its half width where it comes out. Where: the head's coat met going back from its tip.)
  const coat = headMeshes(F, new Set()).filter((o) => o.material?.userData?.feather || o.material?.userData?.fur);
  const tip = new THREE.Vector3(E.c.x, E.c.y, E.c.z + E.h.z);
  const zs = surfaceOut(trisNear(coat, toHead, tip, 2.5 * E.h.z), tip, new THREE.Vector3(0, 0, 1), 2 * E.h.z, 0, 0).mid;
  const wExit = Number.isFinite(zs) ? clamp((tip.z + zs - E.c.z) / E.h.z, -1, 0.6) : -1;
  const wOn = (w) => wExit + ((w + 1) * (1 - wExit)) / 2, zOf = (w) => E.c.z + w * E.h.z;
  const zx = zOf(Math.max(-0.98, wExit)), hw = clamp((slice(zx, 0).p.x - slice(zx, Math.PI).p.x) / 2, 0.3 * E.h.x, E.h.x);
  if (B.cere) {
    const C = B.cere, na = 24, nw = 5, pos = [], idx = [];
    const w0 = Math.max(-0.98, wOn(-0.98) - (RULES.fit?.beakTuck ?? 0.06)), w1 = wOn(-0.98 + 2 * (C.len ?? 0.3));
    for (let j = 0; j <= nw; j++) {
      const w = w0 + ((w1 - w0) * j) / nw;
      for (let i = 0; i <= na; i++) {
        const a = (i / na) * Math.PI * 2;
        const { p, n } = slice(zOf(w), a);
        // (thicker on top, thinning to its front edge and under the beak)
        const t = (C.thick ?? 0.12) * hw * (0.5 + 0.5 * Math.max(0, n.y)) * (1 - 0.6 * (j / nw) ** 2);
        p.addScaledVector(n, t);
        pos.push(p.x, p.y, p.z);
      }
    }
    for (let j = 0; j < nw; j++)
      for (let i = 0; i < na; i++) {
        const a = j * (na + 1) + i, b = a + na + 1;
        idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    cg.setIndex(idx);
    cg.computeVertexNormals();
    // (its normals out of the beak)
    const N = cg.attributes.normal, P = cg.attributes.position, mid = Math.floor(N.count / 2);
    if (_v.set(P.getX(mid) - E.c.x, P.getY(mid) - E.c.y, 0).dot(new THREE.Vector3(N.getX(mid), N.getY(mid), N.getZ(mid))) < 0) {
      for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
      cg.setIndex(idx);
      cg.computeVertexNormals();
    }
    cg.computeBoundingSphere();
    const m = closePart(F, new THREE.Mesh(cg, faceMat(C.colour ?? [0.6, 0.45, 0.1], C.rough ?? 0.5)), head);
    m.name = 'cere';
  }
  if (B.nares) {
    const N = { rim: false, ...B.nares };
    for (const s of [-1, 1]) {
      const at = N.at ?? [0.55, 0.35, -0.6];
      // (at: [across, up] its turn round the beak, its third its place along it)
      const { p, n } = slice(zOf(wOn(at[2])), Math.atan2(at[1], s * at[0]));
      const lift = B.cere ? (B.cere.thick ?? 0.12) * hw * (0.5 + 0.5 * Math.max(0, n.y)) : 0;
      p.addScaledVector(n, lift);
      for (const m of nostrilSlit(N, p, n, hw, s, N.skin ?? [0.1, 0.08, 0.06])) {
        m.name = 'naris';
        closePart(F, m, head);
      }
    }
  }
  g.dispose();
}
/**
 * A bird of prey's brow ridge (brow: a feathered shelf over each eye that shades it): an ellipsoid at at [up, out, forward]
 * × the eye's radius from its middle (out to its side), of half sizes size [long, wide, thick] × the same, its front edge
 * tilted down by tilt and turned in by yaw; its colour the plumage's (colour, else the figure's base), on the head.
 */
function birdBrows(F, B) {
  const head = F.head?.isObject3D ? F.head : null;
  if (!head) return;
  const colour = B.colour ?? F.plumage?.base ?? F.pl?.base ?? [0.2, 0.14, 0.08];
  for (const E of F.face.eyes) {
    const { g, E: box } = inHead(F, E.mesh.children.find((o) => o.name === 'eyeFar') ?? E.mesh);
    g.dispose();
    const r = Math.max(box.h.x, box.h.y, box.h.z), s = Math.sign(box.c.x) || 1;
    const [up, out, fwd] = B.at ?? [0.9, 0.3, 0.2], [L, W, T] = B.size ?? [1.6, 0.6, 0.35];
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 10), faceMat(colour.map((v) => Math.round(v * 1000) / 1000), B.rough ?? 0.8));
    m.name = 'brow';
    m.scale.set(W * r, T * r, L * r);
    m.position.set(box.c.x + s * out * r, box.c.y + up * r, box.c.z + fwd * r);
    m.rotation.set(B.tilt ?? 0.25, -s * (B.yaw ?? 0.2), 0, 'YXZ');
    closePart(F, m, head);
  }
}

/* ───────────────────────── a skinned beast's face (WP-ANIMALHEADS2) ───────────────────────── */

/**
 * A hoofed beast's or the fox's face found on its figure, once per template (render/beasts.js template): its plain parts
 * (one skinned geometry: hooves, eyes, noses, horns) parted into pieces by their triangles, those on its head bone
 * looked at: its eyes the highest pair of balls mirrored across it (a pupil drawn on one, a goat's, a fox's: the way it
 * looks), its nostrils the front-most pair below them (a horse's, a cow's), else its nose the front-most piece in its
 * middle (a deer's, a sheep's, a goat's, a fox's). The eyes' and nostrils' pieces moved onto bones of their own under the
 * head (`face:*`, at their middles), so a beast close up can put them at nothing and draw its close ones there
 * (beastCreatureFace). Its hide's points on the head kept (their place, normal, colour) for its muzzle's hair and the
 * nostrils' rims. bones: the template's bones (its hooves' too); plain: its plain geometry (its skin's indices copied
 * before they are changed); hide: the figure's hide. → { bones (to add), eyes, nostrils, nose, head (its rest place),
 * hide } or null (a species without face data, a figure without a head bone).
 */
export function beastFaceTemplate(species, bones, plain, hide) {
  const R = faceRules(species);
  if (!R?.eye || !plain?.index || !plain.attributes.skinIndex) return null;
  const head = bones.findIndex((b) => b.name === 'head');
  if (head < 0) return null;
  const P = plain.attributes.position.array, SI = plain.attributes.skinIndex.array, I = plain.index.array;
  const C = plain.attributes.color?.array;
  const n = P.length / 3;
  const up = Int32Array.from({ length: n }, (_, i) => i);
  const find = (i) => {
    while (up[i] !== i) i = up[i] = up[up[i]];
    return i;
  };
  for (let t = 0; t + 2 < I.length; t += 3) {
    const a = find(I[t]);
    up[find(I[t + 1])] = a;
    up[find(I[t + 2])] = a;
  }
  const by = new Map();
  for (let i = 0; i < n; i++) {
    if (SI[i * 4] !== head) continue;
    const r = find(i);
    (by.get(r) ?? by.set(r, []).get(r)).push(i);
  }
  const pieces = [];
  for (const ids of by.values()) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const i of ids) for (let k = 0; k < 3; k++) (lo[k] = Math.min(lo[k], P[i * 3 + k])), (hi[k] = Math.max(hi[k], P[i * 3 + k]));
    const c = lo.map((v, k) => (v + hi[k]) / 2), h = lo.map((v, k) => (hi[k] - v) / 2);
    const col = C ? [C[ids[0] * 3], C[ids[0] * 3 + 1], C[ids[0] * 3 + 2]] : [0.05, 0.03, 0.02];
    pieces.push({ ids, c, h, r: Math.max(...h), round: Math.min(...h) > 0.6 * Math.max(...h), col });
  }
  const big = pieces.filter((p) => p.ids.length >= 8);
  const pairs = [];
  for (const a of big)
    if (a.c[0] > 1e-4 && a.round)
      for (const b of big) {
        const tol = a.r * 0.3;
        if (b !== a && b.round && Math.abs(a.c[0] + b.c[0]) < tol && Math.abs(a.c[1] - b.c[1]) < tol && Math.abs(a.c[2] - b.c[2]) < tol && Math.abs(a.r - b.r) < tol) pairs.push([b, a]);
      }
  if (!pairs.length) return null;
  // (the eyes: the highest pair, the larger of two as high)
  pairs.sort((p, q) => q[0].c[1] - p[0].c[1] || q[0].r - p[0].r);
  const eyes = pairs[0];
  // (the nostrils: the front-most pair below the eyes and before them)
  const nos = pairs.filter((p) => p !== eyes && p[0].c[1] < eyes[0].c[1] && p[0].c[2] > eyes[0].c[2]).sort((p, q) => q[0].c[2] - p[0].c[2])[0] ?? null;
  // (else its nose: the front-most piece in its middle)
  const mids = big.filter((p) => Math.abs(p.c[0]) < p.r * 0.3 && p.c[1] < eyes[0].c[1]).sort((p, q) => q.c[2] - p.c[2]);
  const nose = nos ? null : mids[0] ?? null;
  // (the bones: each eye with what is drawn on it (its pupil, the stray points of its poles), each nostril)
  const out = { bones: [], eyes: [], nostrils: [], nose: nose ? { c: nose.c, r: nose.r, h: nose.h } : null, head: bones[head].pos.slice(), hide: null };
  const si = new Uint16Array(SI), sw = new Float32Array(plain.attributes.skinWeight.array);
  const claim = (piece, name) => {
    const k = bones.length + out.bones.length;
    out.bones.push({ name, parent: 'head', pos: piece.c.slice() });
    const near = pieces.filter((p) => p === piece || Math.hypot(p.c[0] - piece.c[0], p.c[1] - piece.c[1], p.c[2] - piece.c[2]) < piece.r * 1.05);
    for (const p of near) for (const i of p.ids) si.set([k, 0, 0, 0], i * 4), sw.set([1, 0, 0, 0], i * 4);
    return near.filter((p) => p !== piece && p.ids.length >= 8);
  };
  eyes.forEach((e, j) => {
    const on = claim(e, j ? 'face:eyeR' : 'face:eyeL');
    // (the way it looks: from its middle to its pupil, else none: the species' aim)
    const pu = on[0];
    const axis = pu ? new THREE.Vector3(pu.c[0] - e.c[0], pu.c[1] - e.c[1], pu.c[2] - e.c[2]).normalize() : null;
    out.eyes.push({ c: e.c, r: e.r, colour: e.col, side: Math.sign(e.c[0]) || 1, axis: axis ? axis.toArray() : null });
  });
  if (nos) nos.forEach((p, j) => (claim(p, j ? 'face:nostrilR' : 'face:nostrilL'), out.nostrils.push({ c: p.c, r: p.r, h: p.h, side: Math.sign(p.c[0]) || 1 })));
  plain.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  plain.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  // (its hide's points on its head: their place, normal and colour)
  const HP = hide?.attributes?.position?.array, HS = hide?.attributes?.skinIndex?.array, HW = hide?.attributes?.skinWeight?.array;
  if (HP && HS) {
    const HN = hide.attributes.normal?.array, HC = hide.attributes.color?.array, pos = [], nrm = [], col = [];
    for (let i = 0; i < HP.length / 3; i++) {
      if (HS[i * 4] !== head || (HW && HW[i * 4] < 0.5)) continue;
      pos.push(HP[i * 3], HP[i * 3 + 1], HP[i * 3 + 2]);
      nrm.push(HN ? HN[i * 3] : 0, HN ? HN[i * 3 + 1] : 0, HN ? HN[i * 3 + 2] : 1);
      col.push(HC ? HC[i * 3] : 0.3, HC ? HC[i * 3 + 1] : 0.2, HC ? HC[i * 3 + 2] : 0.15);
    }
    out.hide = { pos: Float32Array.from(pos), nrm: Float32Array.from(nrm), col: Float32Array.from(col) };
    // (WP-ANIMALEYES: its hide's triangles on its head (a corner on it), for the close eyes' place before its skin: eyeOut;
    // a fitted beast's hide its plain parts too, its eyes on their face bones now, not on its head)
    const HI = hide.index?.array, nt = HI ? HI.length : HP.length / 3, on = (i) => HS[i * 4] === head && (!HW || HW[i * 4] >= 0.5), tris = [];
    for (let t = 0; t + 2 < nt; t += 3) {
      const a = HI ? HI[t] : t, b = HI ? HI[t + 1] : t + 1, c = HI ? HI[t + 2] : t + 2;
      if (on(a) || on(b) || on(c)) for (const i of [a, b, c]) tris.push(HP[i * 3], HP[i * 3 + 1], HP[i * 3 + 2]);
    }
    out.hide.tris = Float32Array.from(tris);
  }
  // (WP-ANIMALHEADS3: nostrils at the end of a chain of bones, an elephant's trunk tip (nostrils.bone): its hide's end
  // there, the way the chain runs, its middle, its radius and colour)
  const NB = R.nostrils?.bone;
  const bi = NB ? bones.findIndex((b) => b.name === NB) : -1;
  const pi = bi >= 0 ? bones.findIndex((b) => b.name === bones[bi].parent) : -1;
  if (!nos && HP && HS && pi >= 0) {
    const at = new THREE.Vector3(...bones[bi].pos), d = at.clone().sub(new THREE.Vector3(...bones[pi].pos));
    const L = d.length();
    d.normalize();
    const ids = [];
    let tmax = -Infinity;
    for (let i = 0; i < HP.length / 3; i++) {
      if (HS[i * 4] !== bi || (HW && HW[i * 4] < 0.5)) continue;
      ids.push(i);
      tmax = Math.max(tmax, (HP[i * 3] - at.x) * d.x + (HP[i * 3 + 1] - at.y) * d.y + (HP[i * 3 + 2] - at.z) * d.z);
    }
    const ring = ids.filter((i) => (HP[i * 3] - at.x) * d.x + (HP[i * 3 + 1] - at.y) * d.y + (HP[i * 3 + 2] - at.z) * d.z > tmax - 0.08 * L);
    if (ring.length >= 6) {
      const c = new THREE.Vector3(), col = [0, 0, 0], HC = hide.attributes.color?.array;
      for (const i of ring) {
        c.x += HP[i * 3] / ring.length;
        c.y += HP[i * 3 + 1] / ring.length;
        c.z += HP[i * 3 + 2] / ring.length;
        for (let k = 0; k < 3; k++) col[k] += (HC ? HC[i * 3 + k] : 0.3) / ring.length;
      }
      // (its end: the ring's middle moved out to the furthest along the chain; its radius the ring's round it)
      c.addScaledVector(d, tmax - c.clone().sub(at).dot(d));
      let r = 0;
      for (const i of ring) r += _v.set(HP[i * 3], HP[i * 3 + 1], HP[i * 3 + 2]).sub(c).projectOnPlane(d).length() / ring.length;
      out.tip = { bone: NB, at: bones[bi].pos.slice(), c: c.toArray(), n: d.toArray(), r, col };
    }
  }
  return out;
}

/** The hide's point on the head nearest p (beastFaceTemplate's hide): { p, n, c } or null. */
function hideNear(H, p) {
  if (!H?.pos.length) return null;
  let best = -1, bd = Infinity;
  for (let i = 0; i < H.pos.length / 3; i++) {
    const d = (H.pos[i * 3] - p.x) ** 2 + (H.pos[i * 3 + 1] - p.y) ** 2 + (H.pos[i * 3 + 2] - p.z) ** 2;
    if (d < bd) (bd = d), (best = i);
  }
  const at = (A) => new THREE.Vector3(A[best * 3], A[best * 3 + 1], A[best * 3 + 2]);
  return { p: at(H.pos), n: at(H.nrm).normalize(), c: [H.col[best * 3], H.col[best * 3 + 1], H.col[best * 3 + 2]] };
}
/** The hide's surface seen from c within reach (beastFaceTemplate's hide): (u) → Vector3, the points nearest that way weighted. */
function hideRadial(H, c, reach, sharp = 30) {
  const pts = [];
  for (let i = 0; i < (H?.pos.length ?? 0) / 3; i++) {
    const x = H.pos[i * 3] - c.x, y = H.pos[i * 3 + 1] - c.y, z = H.pos[i * 3 + 2] - c.z, l = Math.hypot(x, y, z);
    if (l > 1e-6 && l < reach) pts.push([x / l, y / l, z / l, l]);
  }
  return (u) => {
    let w = 0, s = 0;
    for (const [x, y, z, l] of pts) {
      const k = Math.exp(sharp * (x * u.x + y * u.y + z * u.z - 1));
      (w += k), (s += k * l);
    }
    return c.clone().addScaledVector(u, w > 0 ? s / w : reach * 0.5);
  };
}

/**
 * A nostril close up (WP-ANIMALHEADS2): a soft flared slit, a dark lens (nostrils.slit: its length and width × r) lying on
 * the skin at p facing n, its top turned in by turn, and its rim, a soft ring round it in the skin's colour × rim.shade.
 * → [the slit, its rim]
 */
function nostrilSlit(N, p, n, r, side, skin, keep = (k, make) => make()) {
  const z = n.clone().normalize();
  const x = new THREE.Vector3(0, 1, 0).cross(z);
  if (x.lengthSq() < 1e-6) x.set(1, 0, 0);
  x.normalize();
  const y = z.clone().cross(x);
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -side * (N.turn ?? 0)));
  const hw = (N.slit?.[1] ?? 0.3) * r, hh = (N.slit?.[0] ?? 1) * r;
  const slit = new THREE.Mesh(keep('slit' + side, () => pupilLens(hw, hh, (N.depth ?? 0.25) * r, N.square ?? 2)), faceMat(N.dark ?? [0.02, 0.012, 0.01], N.darkRough ?? 0.55));
  slit.name = 'nostril';
  slit.position.copy(p).addScaledVector(z, (N.lift ?? 0.05) * r);
  slit.quaternion.copy(q);
  // (WP-ANIMALHEADS3: rim false, none: a bird's nares, an ape's nostrils in its own sculpted nose)
  if (N.rim === false) return [slit];
  const g = keep('rim' + side, () => {
    const ring = [], rad = [], k = 24, rr = (N.rim?.r ?? 0.18) * r;
    for (let j = 0; j <= k; j++) {
      const a = (j / k) * Math.PI * 2;
      // (fuller at the outer side: the wing of the nostril flared)
      const f = 1 + (N.rim?.flare ?? 0.3) * Math.max(0, Math.cos(a) * side);
      ring.push(new THREE.Vector3(Math.cos(a) * (hw + rr) * f, Math.sin(a) * (hh + rr * 0.6), 0));
      rad.push(rr * f);
    }
    return tubesGeometry([tube(ring, rad, 6)]);
  });
  const shade = N.rim?.shade ?? 0.8;
  const rim = new THREE.Mesh(g, faceMat(skin.map((v) => Math.round(v * shade * 1000) / 1000), N.rim?.rough ?? 0.6));
  rim.name = 'nostrilRim';
  rim.position.copy(slit.position);
  rim.quaternion.copy(q);
  return [slit, rim];
}

/**
 * A skinned beast's face close up (WP-ANIMALHEADS2; render/beasts.js buildBeast), from its template's face
 * (beastFaceTemplate) and its species' data: on its head bone each eye an iris under a cornea with its pupil (a bar, a
 * slit) by the light at its eyes, its nostrils soft flared slits (on its nose where it has no pair of its own), its
 * muzzle's hair; drawn at the close rungs only, its plain eyes and nostrils (their bones) at nothing there. bones: its
 * bones by name (every one: the face's too). → bool
 */
export function beastCreatureFace(F, FT, species, bones) {
  const R = faceRules(species);
  const headBone = bones?.head;
  if (!R?.eye || !FT || !headBone) return false;
  const H0 = new THREE.Vector3(...FT.head);
  const local = (a) => new THREE.Vector3(a[0], a[1], a[2]).sub(H0);
  F.faceParts ??= new Set();
  F.face = { species, on: null, eyes: [], extras: [], twins: [], wide: 1, wideTo: 1, lt: 0, pupilOf: new Map(), rules: R };
  F.face.hide = FT.bones.map((b) => bones[b.name]).filter(Boolean);
  F.pupilWide = 1;
  // (its geometry made once for its template, shared by every one of them)
  FT.geo ??= new Map();
  const keep = (k, make) => FT.geo.get(k) ?? FT.geo.set(k, make()).get(k);
  FT.eyes.forEach((e, j) => {
    const r = e.r;
    const ball = keep('ball' + j, () => eyeBall(r, R.eye));
    // (the way it looks: its pupil's on the figure, else the species' aim)
    let aim = R.eye.aim ?? [0, 0];
    if (e.axis) aim = [Math.atan2(Math.abs(e.axis[0]), e.axis[2]), Math.asin(clamp(e.axis[1], -1, 1))];
    const q = eyeTurn(aim, e.side);
    const axis = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    // (WP-ANIMALEYES: its iris before its hide: its plain ball sunk in its head shows a cap about as wide as the limbus, the
    // iris set back under it lay behind the skin; the close eye moved out along its axis, once for its template)
    if (!ball.placed) {
      ball.placed = true;
      const ec = new THREE.Vector3(...e.c);
      ball.out = eyeOut(FT.hide?.tris ?? null, ec, axis, r, ball);
      const C0 = local(e.c).addScaledVector(axis, ball.out);
      ball.geo.applyQuaternion(q).translate(C0.x, C0.y, C0.z);
    }
    const c = local(e.c).addScaledVector(axis, ball.out ?? 0);
    const closeMat = irisMat(R.eye.colour ?? e.colour, R.eye);
    const mesh = closePart(F, new THREE.Mesh(ball.geo, closeMat), headBone);
    mesh.name = 'eye';
    const cornea = closePart(F, new THREE.Mesh(keep('cornea' + j, () => corneaDome(r, ball.rLimb, ball.zLimb, R.eye)), corneaMat(R.eye.cornea?.rough ?? 0.03)), headBone);
    cornea.name = 'cornea';
    cornea.position.copy(c);
    cornea.quaternion.copy(q);
    cornea.renderOrder = 1;
    const PS = pupilShape(R.eye, r, ball.rLimb);
    const pupil = closePart(F, new THREE.Mesh(keep('pupil' + j, () => pupilLens(PS.hw, PS.hh, Math.max(r * 0.03, 1e-4), PS.n)), faceMat(R.eye.dark ?? [0.008, 0.006, 0.006], R.eye.darkRough ?? 0.3)), headBone);
    pupil.name = 'pupil';
    const at = c.clone().addScaledVector(axis, ball.zIris + r * 0.03);
    pupil.quaternion.copy(q);
    F.face.pupilOf.set(pupil, PS);
    F.face.eyes.push({ mesh, farGeo: null, closeGeo: ball.geo, closeMat, cornea, axis, pupil, pupilFar: at, pupilClose: at, made: true, c, r, rLimb: ball.rLimb, out: ball.out ?? 0 });
  });
  // the nostrils: soft flared slits on the skin where its plain ones were, else on its nose
  const N = R.nostrils;
  if (N) {
    const spots = [];
    if (FT.nostrils.length) for (const s of FT.nostrils) spots.push({ at: new THREE.Vector3(...s.c), r: s.r, h: s.h, side: s.side });
    else if (FT.nose && N.at && !N.bone) {
      const c = new THREE.Vector3(...FT.nose.c), h = FT.nose.h;
      for (const s of [-1, 1]) {
        const u = new THREE.Vector3(s * N.at[0], N.at[1], 0);
        u.z = Math.sqrt(Math.max(0.05, 1 - u.x * u.x - u.y * u.y));
        spots.push({ at: new THREE.Vector3(c.x + u.x * h[0], c.y + u.y * h[1], c.z + u.z * h[2]), n: u.clone().normalize(), r: FT.nose.r * (N.size ?? 0.35), side: s, onNose: true });
      }
    }
    spots.forEach((s, j) => {
      // (WP-ANIMALHEADS3: nostrils in a plain part that faces a way of its own, a boar's disc: on the part's front there)
      if (N.facing && !s.onNose) {
        const n = new THREE.Vector3(...N.facing).normalize();
        const p = s.at.clone().addScaledVector(n, (s.h ? Math.min(...s.h) : s.r) * 0.9);
        const skin = N.skin ?? [0.3, 0.22, 0.2];
        for (const m of nostrilSlit(N, local(p.toArray()), n, s.r * (N.size ?? 1), s.side, skin, (k, make) => keep('n' + j + k, make))) closePart(F, m, headBone);
        return;
      }
      const near = s.onNose ? null : hideNear(FT.hide, s.at);
      const p = near ? near.p : s.at, n = near ? near.n : s.n ?? new THREE.Vector3(0, 0, 1);
      const skin = N.skin ?? near?.c ?? [0.05, 0.04, 0.04];
      for (const m of nostrilSlit(N, local(p.toArray()), n, s.r * (s.onNose ? 1 : N.size ?? 1), s.side, skin, (k, make) => keep('n' + j + k, make))) closePart(F, m, headBone);
    });
    // (WP-ANIMALHEADS3: at the end of a chain, an elephant's trunk tip: two nostrils side by side in its end, on its last bone)
    const TP = FT.tip, tipBone = TP ? bones[TP.bone] : null;
    if (TP && tipBone) {
      const c = new THREE.Vector3(...TP.c), n = new THREE.Vector3(...TP.n), at = new THREE.Vector3(...TP.at);
      const side = new THREE.Vector3(1, 0, 0).projectOnPlane(n).normalize(), fore = n.clone().cross(side).normalize();
      for (const s of [-1, 1]) {
        const p = c.clone().addScaledVector(side, s * (N.at?.[0] ?? 0.35) * TP.r).addScaledVector(fore, (N.at?.[1] ?? 0) * TP.r).sub(at);
        for (const m of nostrilSlit(N, p, n, TP.r * (N.size ?? 0.3), s, N.skin ?? TP.col, (k, make) => keep('t' + s + k, make))) closePart(F, m, tipBone);
      }
    }
  }
  // the muzzle's hair: rows round its lips, on its hide seen from inside its muzzle
  const W = R.whiskers;
  if (W?.beast && FT.hide && FT.eyes.length) {
    const span = Math.abs(FT.eyes[0].c[0]);
    const front = FT.nostrils.length ? FT.nostrils.reduce((a, s) => a.add(new THREE.Vector3(...s.c).multiplyScalar(1 / FT.nostrils.length)), new THREE.Vector3()) : FT.nose ? new THREE.Vector3(...FT.nose.c) : null;
    if (front) {
      const g = keep('whiskers', () => {
        const c0 = front.clone().add(new THREE.Vector3(...W.beast.centre).multiplyScalar(span));
        const surf = hideRadial(FT.hide, c0, span * (W.beast.reach ?? 1.2));
        const hw = Math.max(1e-4, Math.abs(surf(new THREE.Vector3(1, 0, 0)).x - c0.x));
        return whiskersGeometry(W, (u) => surf(u).sub(H0), hw, c0.clone().sub(H0));
      });
      const m = closePart(F, new THREE.Mesh(g, faceMat(W.colour, W.rough)), headBone);
      m.name = 'whiskers';
    }
  }
  // (WP-ANIMALFACE2: the brow whiskers over each eye, out of its hide; once for its template)
  if (R.browWhiskers && W && FT.eyes.length) {
    const g = keep('brow', () => {
      const list = FT.eyes.map((e) => browWhiskersGeometry(R.browWhiskers, FT.hide?.tris ?? null, new THREE.Vector3(...e.c), e.r, e.side || 1, new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)));
      const pos = [], nrm = [], idx = [];
      for (const b of list) {
        const o = pos.length / 3;
        pos.push(...b.attributes.position.array);
        nrm.push(...b.attributes.normal.array);
        for (const i of b.index.array) idx.push(i + o);
      }
      const out = new THREE.BufferGeometry();
      out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      out.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
      out.setIndex(idx);
      out.translate(-H0.x, -H0.y, -H0.z);
      out.computeBoundingSphere();
      return out;
    });
    browPart(F, g, R, headBone);
  }
  creatureFaceLod(F, 0);
  return true;
}

/* ───────────────────────── a sculpted primate's face (WP-ANIMALHEADS3) ───────────────────────── */

/**
 * A point on a sculpt's surface: from p0 along dir (unit) till its field (render/sculpt.js fieldAt: below 0 inside) is
 * crossed within len, its place refined; its normal the field's slope. → { p, n } or null (missed).
 */
function sculptHit(prims, p0, dir, len) {
  const f = (p) => fieldAt(prims, p.x, p.y, p.z);
  const at = (t) => p0.clone().addScaledVector(dir, t);
  let a = 0, b = -1;
  if (f(at(0)) < 0) return null;
  for (let k = 1; k <= 64; k++) {
    const t = (len * k) / 64;
    if (f(at(t)) < 0) {
      b = t;
      break;
    }
    a = t;
  }
  if (b < 0) return null;
  for (let k = 0; k < 10; k++) {
    const m = (a + b) / 2;
    if (f(at(m)) < 0) b = m;
    else a = m;
  }
  const p = at((a + b) / 2), e = len * 1e-3;
  const n = new THREE.Vector3(
    f(_v.set(p.x + e, p.y, p.z)) - f(_v.set(p.x - e, p.y, p.z)),
    f(_v.set(p.x, p.y + e, p.z)) - f(_v.set(p.x, p.y - e, p.z)),
    f(_v.set(p.x, p.y, p.z + e)) - f(_v.set(p.x, p.y, p.z - e)),
  ).normalize();
  return { p, n };
}

const SCULPT_GEO = new WeakMap();
const Z = new THREE.Vector3(0, 0, 1);
/**
 * A great ape's or a monkey's face close up (render/apes.js, render/monkeys.js: a sculpted skin over its own bones;
 * WP-ANIMALHEADS3), from its figure's face (face: eye, re, eyeAx, iris, mouth, mw, hk), its rest and its head's prims,
 * and its species' data (sculpt: true entries). Its eyes human-like: a ball with the iris (its figure's colour) set back
 * under a cornea, its white beyond (eye.sclera), a round pupil made, its width by the light; each on a follower of its
 * eye's bone (its gaze), the sculpt's painted eyeball at nothing close up (that bone's scale: face.hide), under its own
 * lids still (they close over it). Its nostrils dark slits found on its sculpted nose (nostrils.at from the mouth's
 * middle × its half width, looking along dir); its lips a soft rim on each lip's bone along the mouth's line (lips: r,
 * span × the half width, up and down off the line, lift, colour). bones: its skeleton's bones; BI their indices by name.
 * → a holder { root, face, faceParts, gaze } for creatureFaceLod / creatureFaceLight / sculptFaceFollow, or null.
 */
export function sculptCreatureFace(F, species, face, rest, prims, BI) {
  const R = faceRules(species);
  if (!R?.eye || !face?.eye || !rest || !F?.bones) return null;
  const C = { root: F.root, faceParts: new Set(), pupilWide: 1, gaze: [] };
  C.face = { species, on: null, eyes: [], extras: [], twins: [], wide: 1, wideTo: 1, lt: 0, pupilOf: new Map(), rules: R, hide: [] };
  // (its geometry made once for its figure's face, shared by every one of that build)
  const cache = SCULPT_GEO.get(face) ?? SCULPT_GEO.set(face, new Map()).get(face);
  const keepG = (k, make) => cache.get(k) ?? cache.set(k, make()).get(k);
  const hk = face.hk ?? 1;
  const restOf = (i) => new THREE.Vector3(...rest[i]);
  const r = face.re * (R.eye.size ?? 1.01);
  const ball = keepG('ball', () => eyeBall(r, R.eye));
  const corn = keepG('cornea', () => corneaDome(r, ball.rLimb, ball.zLimb, R.eye));
  const PS = pupilShape(R.eye, r, ball.rLimb);
  const lens = keepG('pupil', () => pupilLens(PS.hw, PS.hh, Math.max(r * 0.03, 1e-4), PS.n));
  const closeMat = irisMat(R.eye.colour ?? face.iris ?? [0.08, 0.04, 0.02], R.eye);
  const dark = faceMat(R.eye.dark ?? [0.008, 0.006, 0.006], R.eye.darkRough ?? 0.3);
  for (const s of [1, -1]) {
    const bi = s > 0 ? BI.eyeL : BI.eyeR, bone = F.bones[bi];
    if (!bone) continue;
    // (a follower of the eye's bone: the bone itself at nothing close up, its painted eyeball with it)
    const gaze = new THREE.Object3D();
    gaze.name = 'gaze';
    F.root.add(gaze);
    C.gaze.push({ o: gaze, bone });
    C.face.hide.push(bone);
    const f = new THREE.Vector3(face.eyeAx[0] * s, face.eyeAx[1], face.eyeAx[2]).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(Z, f);
    const mesh = closePart(C, new THREE.Mesh(ball.geo, closeMat), gaze);
    mesh.name = 'eye';
    mesh.position.set(face.eye[0] * s, face.eye[1], face.eye[2]).sub(restOf(bi));
    mesh.quaternion.copy(q);
    const cornea = closePart(C, new THREE.Mesh(corn, corneaMat(R.eye.cornea?.rough ?? 0.03)), mesh);
    cornea.name = 'cornea';
    cornea.renderOrder = 1;
    const pupil = closePart(C, new THREE.Mesh(lens, dark), mesh);
    pupil.name = 'pupil';
    const pa = new THREE.Vector3(0, 0, ball.zIris + r * 0.03);
    pupil.position.copy(pa);
    C.face.pupilOf.set(pupil, PS);
    C.face.eyes.push({ mesh, farGeo: null, closeGeo: ball.geo, closeMat, cornea, axis: Z.clone(), pupil, pupilFar: pa, pupilClose: pa, made: true });
  }
  const head = F.bones[BI.head];
  const M = new THREE.Vector3(...face.mouth), mw = face.mw;
  // the nostrils: on its nose as its prims melt it, looked for from in front and below
  const N = R.nostrils;
  if (N && head && prims?.length) {
    const dir = new THREE.Vector3(...(N.dir ?? [0, 0.4, -1])).normalize();
    for (const s of [-1, 1]) {
      const hit = keepG('nos' + s, () => {
        const target = new THREE.Vector3(s * N.at[0] * mw, M.y + N.at[1] * mw, M.z);
        return sculptHit(prims, target.addScaledVector(dir, -0.12 * hk), dir, 0.24 * hk);
      });
      if (!hit) continue;
      const p = hit.p.clone().sub(restOf(BI.head));
      for (const m of nostrilSlit({ rim: false, ...N }, p, hit.n, mw * (N.size ?? 0.2), s, N.skin ?? [0.05, 0.04, 0.04], (k, make) => keepG('ns' + s + k, make))) {
        closePart(C, m, head);
      }
    }
  }
  // the lips: a soft rim along each lip on its own bone (the upper on lipUp, the lower on lipLo), lying on the skin
  const Lp = R.lips;
  if (Lp && prims?.length) {
    for (const [k, dy] of [['lipUp', Lp.up ?? 0.12], ['lipLo', -(Lp.down ?? 0.14)]]) {
      const bone = F.bones[BI[k]];
      if (!bone) continue;
      const g = keepG('lip' + k, () => {
        const pts = [], rad = [], n = 14;
        for (let j = 0; j <= n; j++) {
          const t = (j / n) * 2 - 1, x = t * (Lp.span ?? 0.75) * mw;
          const y = M.y + dy * mw * (1 - 0.35 * t * t);
          const hit = sculptHit(prims, new THREE.Vector3(x, y, M.z + 0.08 * hk), new THREE.Vector3(0, 0, -1), 0.16 * hk);
          const p = hit ? hit.p.addScaledVector(hit.n, (Lp.lift ?? 0) * mw) : new THREE.Vector3(x, y, M.z);
          pts.push(p.sub(restOf(BI[k])));
          rad.push((Lp.r ?? 0.06) * mw * (1 - 0.6 * Math.abs(t) ** 3));
        }
        return tubesGeometry([tube(pts, rad, 6)]);
      });
      const m = closePart(C, new THREE.Mesh(g, faceMat(Lp.colour ?? [0.04, 0.03, 0.03], Lp.rough ?? 0.4)), bone);
      m.name = 'lips';
    }
  }
  creatureFaceLod(C, 0);
  return C;
}

/** A sculpted primate's eye followers set to its eyes' bones as posed this frame (sculptCreatureFace). */
export function sculptFaceFollow(C) {
  for (const g of C?.gaze ?? []) g.o.position.copy(g.bone.position), g.o.quaternion.copy(g.bone.quaternion);
}
