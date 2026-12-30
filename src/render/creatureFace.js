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
 *   CREATURE_FACE                       the rules
 *   faceRules(species)                  → a species' entry (its `as` resolved), or null
 *   faceAt(rung)                        whether the close face is drawn at a rung
 *   shapeCreatureFace(F, species)       the head, muzzle and ears shaped (before shortFaceFur) → bool
 *   closeCreatureFace(F, species)       the nose, the eyes, pupils, whiskers, lips, the ears' inner fur (after noseLeather);
 *                                       F.face, F.faceParts → bool
 *   creatureFaceLod(F, rung)            the close face or the plain one by the rung → whether the close one is drawn
 *   creatureFaceLight(F, dt, scene?)    the pupils' width by the light at the eyes (F.pupilWide, read by the pose)
 *   irisTexture(colour, R)              the iris's texture for an eye colour (linear rgb; cached)
 */
import * as THREE from 'three';
import RULES from '../files/rules/creatureFace.json' with { type: 'json' };
import { eyeLuxAt } from '../operator/eyeAim.js';
import { pupilMm, EYE_RULES } from '../operator/eyeLife.js';

export const CREATURE_FACE = RULES;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
};

/** A species' entry, its `as` (another species' entry under its own keys) resolved; null: none. */
export function faceRules(species) {
  let R = RULES.species?.[species];
  if (!R) return null;
  for (let k = 0; R.as && k < 4; k++) R = { ...(RULES.species[R.as] ?? {}), ...R, as: RULES.species[R.as]?.as };
  return R;
}
/** Whether the close face is drawn at a rung (0 close, 1 near, 2 far). */
export const faceAt = (rung = 0) => (rung ?? 0) <= (RULES.lodMax ?? 1);

/* ───────────────────────── geometry helpers ───────────────────────── */

/** A mesh's geometry as an axis-aligned ellipsoid in its own frame ({ c, h }), or null when it is not one. */
function ellipsoidOf(geo, tol = 0.02) {
  const P = geo?.attributes?.position;
  if (!P || P.count < 20) return null;
  geo.computeBoundingBox();
  const c = geo.boundingBox.getCenter(new THREE.Vector3()), h = geo.boundingBox.getSize(new THREE.Vector3()).multiplyScalar(0.5);
  if (!(h.x > 0 && h.y > 0 && h.z > 0)) return null;
  const v = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) if (Math.abs(v.fromBufferAttribute(P, i).sub(c).divide(h).length() - 1) > tol) return null;
  return { c, h };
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
  if (head && R.head?.segments) {
    const E = ellipsoidOf(head.geometry);
    if (E) {
      const old = head.geometry;
      head.geometry = furredGeometry(old, unitSphere(R.head.segments), E);
      old.dispose();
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
      F.faceMuzzle = { mesh: muzzle, E };
      done = true;
    }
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
/** A plain material of the face (a colour, its roughness), shared. */
function faceMat(colour, rough) {
  const k = `p|${colour.join(',')}|${rough}`;
  if (!MATS.has(k)) MATS.set(k, keep(new THREE.MeshStandardMaterial({ color: new THREE.Color(...colour), roughness: rough })));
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
  const k = `t|${colour.map((x) => x.toFixed(3)).join(',')}|${R.texture}|${R.limbus}|${R.collar}|${R.fibres}`;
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
      const rim = ss(0.97, 1.0, r);
      const c = colour.map((v, ch) => {
        const warm = ch === 0 ? 1.08 : ch === 2 ? 0.85 : 1;
        return (v * s * (collar > 1.02 ? warm : 1)) * (1 - rim) + v * 0.12 * rim;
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
  const k = `i|${colour.map((x) => x.toFixed(3)).join(',')}`;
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
  if (R.eye) for (const e of F.eyes ?? []) {
    if (!e?.isMesh) continue;
    const E = ellipsoidOf(e.geometry, 0.05);
    if (!E) continue;
    const r = Math.max(E.h.x, E.h.y, E.h.z);
    const ball = eyeBall(r, R.eye);
    ball.geo.translate(E.c.x, E.c.y, E.c.z);
    const farGeo = e.geometry, farMat = e.material;
    const colour = farMat.color ? [farMat.color.r, farMat.color.g, farMat.color.b] : [0.3, 0.4, 0.1];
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
    cornea.position.copy(E.c);
    cornea.renderOrder = 1;
    // (its pupil: the nearest of the figure's, a child of the eye now so it closes with it)
    let pupil = null, best = Infinity;
    const ec = e.localToWorld(E.c.clone());
    for (const p of F.pupils ?? []) {
      const d = p.getWorldPosition(_v).distanceTo(ec);
      if (d < best && d < r * 3) (best = d), (pupil = p);
    }
    const rec = { mesh: e, farGeo, farMat, closeGeo: ball.geo, closeMat, twin, cornea, pupil: null, pupilFar: null, pupilClose: null };
    if (pupil?.isMesh) {
      e.attach(pupil);
      const round = R.eye.pupil === 'round';
      const hw = R.eye.w * r, hh = round ? hw : R.eye.h * ball.rLimb;
      const old = pupil.geometry;
      pupil.geometry = new THREE.SphereGeometry(1, 16, 10).scale(hw, hh, Math.max(r * 0.03, 1e-4));
      old.dispose?.();
      rec.pupil = pupil;
      rec.pupilFar = pupil.position.clone();
      rec.pupilClose = new THREE.Vector3(rec.pupilFar.x, rec.pupilFar.y, E.c.z + ball.zIris + r * 0.03);
    }
    F.face.eyes.push(rec);
  }
  // the whiskers and the lips on the muzzle (its pads' shape: shapeCreatureFace)
  const MZ = F.faceMuzzle;
  if (MZ && (R.whiskers || R.lips)) {
    const { mesh, E } = MZ;
    const parent = mesh.parent ?? F.head;
    _m.copy(parent.matrixWorld).invert().multiply(mesh.matrixWorld);
    const at = (u) => {
      const w = muzzleAt(u, R.muzzle);
      return new THREE.Vector3(E.c.x + w.x * E.h.x, E.c.y + w.y * E.h.y, E.c.z + w.z * E.h.z).applyMatrix4(_m);
    };
    const hw = E.h.x;
    if (R.whiskers) {
      const W = R.whiskers, n = W.segments ?? 8, tubes = [];
      W.rows.forEach(([ux, uy, count], row) => {
        for (const s of [-1, 1])
          for (let k = 0; k < count; k++) {
            const u = new THREE.Vector3(s * ux, uy, 0);
            u.z = Math.sqrt(Math.max(0.05, 1 - u.x * u.x - u.y * u.y));
            const root = at(u.clone().add(new THREE.Vector3(0, (k - (count - 1) / 2) * 0.05, 0)).normalize());
            // (out to its side, fanned up and down by its place in the row, a little forward)
            const el = (W.lift ?? 0) * (1 - row) + (k - (count - 1) / 2) * W.spread;
            const dir = new THREE.Vector3(s * Math.cos(el), Math.sin(el), 0.35).normalize();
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
      const m = new THREE.Mesh(tubesGeometry(tubes), faceMat(W.colour, W.rough));
      m.name = 'whiskers';
      closePart(F, m, parent);
    }
    if (R.lips) {
      const Lp = R.lips, tubes = [], n = 10;
      const lift = (u) => at(u).add(_v.copy(at(u)).sub(new THREE.Vector3(E.c.x, E.c.y, E.c.z).applyMatrix4(_m)).normalize().multiplyScalar(Lp.lift * hw));
      const P0 = R.muzzle.philtrum?.y ?? [-0.7, 0.3];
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
  if (X.on === on) return on;
  X.on = on;
  if (F.faceDraws) {
    for (const m of F.faceDraws) m.visible = on;
    for (const t of X.twins) t.scale.setScalar(on ? 0 : 1);
  } else {
    for (const e of X.eyes) (e.mesh.geometry = on ? e.closeGeo : e.farGeo), (e.mesh.material = on ? e.closeMat : e.farMat);
    for (const o of X.extras) o.visible = on;
  }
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
      const e = X.eyes[0].mesh;
      e.getWorldPosition(_p);
      _n.set(0, 0, 1).applyQuaternion(e.getWorldQuaternion(_q)).normalize();
      const P = EYE_RULES.pupil;
      const k = clamp((pupilMm(eyeLuxAt(sc, _p, _n), P) - P.min) / Math.max(1e-3, P.max - P.min), 0, 1);
      X.wideTo = L.wide[0] + (L.wide[1] - L.wide[0]) * k;
    }
  }
  X.wide += (X.wideTo - X.wide) * (1 - Math.exp(-Math.max(0, dt) / Math.max(1e-3, L.tau ?? 0.6)));
  F.pupilWide = X.wide;
  return X.wide;
}
