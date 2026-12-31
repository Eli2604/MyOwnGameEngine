/**
 * A dog's head (FEAT-377, WP-HEADCLOTH; WP-HUMANPAGE): the head editor's dog (human.html &head=dog, ui/headClothLab.js).
 * Its mesh is a 📦 library object (public/library/objects/anatomy/animal-heads/dog, objects/animalHead.js; the rules' cloth
 * preset names it: src/files/rules/headCloth.json presets.dog.object): shipped as masses sculpted (render/sculpt.js: the
 * cranium, the stop, the brows, the cheeks, the muzzle and the lower jaw, the flews (the upper lips) and their dark edges
 * hanging over the jaw, the nose's leather with its nostrils, the eyes, the dropped ears, the neck and the dewlap), or a
 * model file of the object's (its .glb, animalHead.model) that replaces them without a change here. Drawn in the apes'
 * coat (render/apes.js coatMaterial and skinGeometry: the skin and its shells of hair in one draw; bare skin leathery, the
 * nose and the eyes wet and glossy, the nose and the lips' edges dark). Its skin is cloth (operator/headClothFig.js
 * SkinCloth over sim/headCloth.js, the behaviour the rules' preset): the flews, jowls, ears and dewlap loose, so a shake of
 * the head throws them and a pull with the mouse stretches them.
 *
 *   DOG_HEAD               the rules' preset (presets.dog: the cloth, the shake, its object's id)
 *   dogHeadSpec(H?, P?)    → the preset with its object's mesh (H: objects/animalHead.js animalHead(P.object); node reads
 *                            it from the disk) laid over it: { ...P, size, sculptCell, shells, colours, prims, model, fur,
 *                            bare, ...clothOver }, or null (the object not read yet, or missing)
 *   loadDogHead(P?)        → Promise of buildDogHead(its spec): the object read (and its model file, when it has one)
 *   dogHeadPrims(spec)     → the sculpt's prims (mirrors laid out, colours by name, × its size)
 *   dogHeadMesh(spec)      → its mesh as the sculpt gives one ({ position, normal, index, color, fur, bare, … }): the sculpt's,
 *                            or spec.geometry's (a model file's, read by loadDogHead)
 *   buildDogHead(spec?)    → { group, pivot, mesh, sculpt, skin (SkinCloth), shakeT, update(dt), shake(), id }
 *       group: put it where the head goes; pivot: what the shake turns (about P.pivot); update(dt) a frame (the
 *       shake, the skin), shake() starts one
 *   groomDogHead(D, groom, doc?) its coat groomed (WP-FURBRUSH, the user's 657: the people's brushes on it): the groom's brushes
 *                          (sim/groom.js, as a dog's head region: length, fill, thin) and its painted zones (sim/coatZones.js:
 *                          the coat shaved or grown back, zones of its own with their length, density and colour) at each
 *                          vertex's head-local rest point, on its coat's attributes (aKindG: length ×, density; aHair and the
 *                          colour where a zone of its own grows: not on the nose's leather nor the eyes, hairMask.json
 *                          creature.dogHead.bare). → the vertices changed. null groom: as built. Its entry's groom (animalHead's
 *                          groom) is drawn when it is built.
 *   DOG_HEAD_GROOM         the groom's context (a dog's: its breed's head region the base the brushes scale)
 *   tintDogHead(D, { coat, eyes })  WP-ANIMALTOOLS (FEAT-466, the triage's 807): its coat and its eyes in the colours set on
 *                          human.html's whole dog (linear rgb arrays; null: as built): its coat's vertices (by 1 − their
 *                          bare) and its eyes' (the vertices nearest the sculpt's eye colour of its named colours, bare)
 *                          each the colour × their own shade against the built one (the mask's and the ears' darker
 *                          coat kept darker), under its groom (the colours as built that groomDogHead paints over). → the
 *                          vertices changed
 */
import * as THREE from 'three';
import { sculpt } from '../render/sculpt.js';
import { skinGeometry, coatMaterial } from '../render/apes.js';
import { HEAD_CLOTH, shakeAt } from '../sim/headCloth.js';
import { SkinCloth } from '../operator/headClothFig.js';
import { animalHead, loadAnimalHead } from '../objects/animalHead.js';
import { resolveGroom, groomBase, groomAt } from '../sim/groom.js';
import { coatZones, coatAt } from '../sim/coatZones.js';
import { HAIR_MASK } from '../sim/hairMask.js';
import { BREEDS } from '../files/creatures.js';

export const DOG_HEAD = HEAD_CLOTH.presets.dog;

/** The preset P with its library object's mesh laid over it (null: the object not read, or missing). */
export function dogHeadSpec(H = animalHead(DOG_HEAD.object), P = DOG_HEAD) {
  if (!H) return null;
  const S = H.sculpt ?? {};
  return { ...P, size: S.size ?? 1, sculptCell: S.sculptCell, shells: S.shells ?? 8, colours: S.colours ?? {}, prims: S.prims ?? null, model: H.model, fur: H.fur, bare: H.bare, id: H.id, groom: H.groom ?? null, ...(H.clothOver ?? {}) };
}

/** The object read (its model file too, when it names one) and the head built. */
export async function loadDogHead(P = DOG_HEAD, { fetch: F = globalThis.fetch } = {}) {
  const H = await loadAnimalHead(P.object, { fetch: F });
  const spec = dogHeadSpec(H, P);
  if (!spec) throw new Error(`the dog's head: its library object ${P.object} not found`);
  if (spec.model) {
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    const r = await F(spec.model);
    if (!r.ok) throw new Error(`the dog's head: ${spec.model} not read (${r.status})`);
    const gltf = await new GLTFLoader().parseAsync(await r.arrayBuffer(), '');
    let geo = null;
    gltf.scene.traverse((o) => (geo ??= o.isMesh ? o.geometry : null));
    if (!geo) throw new Error(`the dog's head: ${spec.model} has no mesh`);
    spec.geometry = geo;
  }
  return buildDogHead(spec);
}

/** The sculpt's prims for a spec (its object's sculpt: prims, colours, size). */
export function dogHeadPrims(P = dogHeadSpec()) {
  const s = P.size ?? 1, C = P.colours ?? {}, out = [];
  const v = (a) => (a ? a.map((x) => x * s) : undefined);
  const one = (q, m) => {
    const flip = (a) => (a && m ? [-a[0], a[1], a[2]] : a);
    const col = typeof q.col === 'string' ? C[q.col] : q.col;
    const p = { type: q.type, k: (q.k ?? 0.02) * s, carve: !!q.carve, bone: 0, col: col ?? C.coat, fur: (q.fur ?? 0) * s, bare: q.bare ?? 0 };
    if (q.type === 'cap') Object.assign(p, { a: v(flip(q.a)), b: v(flip(q.b)), ra: q.ra * s, rb: (q.rb ?? q.ra) * s });
    else Object.assign(p, { c: v(flip(q.c)), r: v(q.r), ...(q.ax ? { ax: flip(q.ax) } : {}), ...(q.ax2 ? { ax2: flip(q.ax2) } : {}) });
    return p;
  };
  // (carves after what they cut: render/sculpt.js melts in order)
  const list = [...P.prims.filter((q) => !q.carve), ...P.prims.filter((q) => q.carve)];
  for (const q of list) {
    out.push(one(q, false));
    if (q.mirror && (q.c?.[0] || q.a?.[0] || q.b?.[0])) out.push(one(q, true));
  }
  return out;
}

/**
 * Its mesh in the sculpt's shape: the masses sculpted, or (a model file's) spec.geometry's: welded positions, its normals
 * (computed when it has none), COLOR_0 (else the coat's colour), _FUR, _BARE (else the object's fur and bare), one bone.
 */
export function dogHeadMesh(P) {
  if (!P.geometry) return sculpt(dogHeadPrims(P), { cell: P.sculptCell, pad: 0.02 });
  const g = P.geometry;
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  const nv = g.getAttribute('position').count;
  const flat = (name, k, fill) => {
    const a = g.getAttribute(name), out = new Float32Array(nv * k);
    for (let i = 0; i < nv; i++) for (let j = 0; j < k; j++) out[i * k + j] = a ? a.getComponent(i, j) : typeof fill === 'function' ? fill(j) : fill;
    return out;
  };
  const coat = P.colours?.coat ?? [1, 1, 1];
  const index = g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({ length: nv }, (_, i) => i);
  const skinWeight = new Float32Array(nv * 4);
  for (let i = 0; i < nv; i++) skinWeight[i * 4] = 1;
  return {
    position: flat('position', 3, 0), normal: flat('normal', 3, 0), index, color: flat('color', 3, (j) => coat[j]),
    fur: flat('_fur', 1, P.fur ?? 0), bare: flat('_bare', 1, P.bare ?? 0), skinIndex: new Float32Array(nv * 4), skinWeight,
    vertices: nv, triangles: index.length / 3,
  };
}

/** The dog's head built (sculpted now: a few hundred ms; a model file's: its mesh as read), its skin as cloth. */
export function buildDogHead(P = dogHeadSpec()) {
  if (!P) throw new Error(`the dog's head: its library object ${DOG_HEAD.object} not read (loadDogHead)`);
  const M = dogHeadMesh(P);
  const g = skinGeometry(M, P.shells ?? 8, 0.4, false);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -0.03, 0), 0.3 * (P.size ?? 1));
  const mesh = new THREE.Mesh(g, coatMaterial());
  mesh.name = 'dogHead';
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  const group = new THREE.Group(), pivot = new THREE.Group();
  group.name = 'dogHeadPreset';
  group.userData.object = P.id ?? DOG_HEAD.object;
  const pv = P.pivot.map((x) => x * (P.size ?? 1));
  pivot.position.fromArray(pv);
  mesh.position.set(-pv[0], -pv[1], -pv[2]);
  pivot.add(mesh);
  group.add(pivot);
  const rest = M.position.slice();
  // (the mesh's own space is the head's frame: its positions are the cloth's head-local ones)
  const skin = new SkinCloth({ geometry: g, pos: rest, n: M.vertices, P, rest, tri: M.index });
  const axis = new THREE.Vector3().fromArray(P.shake.axis).normalize();
  const D = {
    group, pivot, mesh, sculpt: M, rest, skin, shakeT: -1, id: group.userData.object,
    /** Its sculpt's named colours (linear: coat, mask, ear, nose, lip, eye), what tintDogHead reads its parts by. */
    colours: P.colours ?? {},
    shake() {
      D.shakeT = 0;
    },
    groom: null,
    /** A frame: the shake on the pivot, then the skin by the mesh's matrix. → the largest offset (m). */
    update(dt) {
      let a = 0;
      if (D.shakeT >= 0) {
        D.shakeT += dt;
        a = shakeAt(D.shakeT, P.shake);
        if (D.shakeT > P.shake.time) D.shakeT = -1;
      }
      pivot.quaternion.setFromAxisAngle(axis, a);
      group.updateMatrixWorld(true);
      return skin.step(mesh.matrixWorld, dt);
    },
  };
  // (WP-FURBRUSH: its entry's groom, when it has one)
  if (P.groom) groomDogHead(D, P.groom);
  return D;
}

const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
/**
 * (WP-ANIMALTOOLS) Its coat and eyes in the colours given (linear rgb; null: as built): on its colours as built (D.built),
 * then its groom drawn over them again. → the vertices changed.
 */
export function tintDogHead(D, { coat = null, eyes = null } = {}) {
  const g = D?.mesh?.geometry, A = g?.attributes;
  if (!A?.color || !A.aHair) return 0;
  D.base ??= { hair: A.aHair.array.slice(), color: A.color.array.slice(), kind: A.aKindG.array.slice() };
  D.built ??= D.base.color.slice();
  const C0 = D.built, out = D.base.color, H = D.base.hair, K = D.colours ?? {}, n = C0.length / 3;
  const coatL = K.coat ? lum(K.coat) : 0, eyeL = K.eye ? lum(K.eye) : 0;
  // (its eyes: the vertices whose built colour is nearer the eye's than any other named colour's)
  const named = Object.entries(K).filter(([, c]) => Array.isArray(c) && c.length >= 3);
  const nearest = (r, gg, b) => {
    let best = null, bd = Infinity;
    for (const [k, c] of named) {
      const d = (r - c[0]) ** 2 + (gg - c[1]) ** 2 + (b - c[2]) ** 2;
      if (d < bd) (bd = d), (best = k);
    }
    return best;
  };
  let ch = 0;
  const c = [0, 0, 0];
  for (let v = 0; v < n; v++) {
    for (let k = 0; k < 3; k++) c[k] = C0[v * 3 + k];
    const bare = Math.max(0, Math.min(1, H[v * 2 + 1] ?? 0));
    let was = true;
    if (coat && coatL > 0 && bare < 1) {
      const s = lum(c) / coatL, w = 1 - bare;
      for (let k = 0; k < 3; k++) c[k] = c[k] * (1 - w) + Math.min(1, coat[k] * s) * w;
      was = false;
    }
    if (eyes && eyeL > 0 && bare > 0.5 && nearest(C0[v * 3], C0[v * 3 + 1], C0[v * 3 + 2]) === 'eye') {
      const s = lum([C0[v * 3], C0[v * 3 + 1], C0[v * 3 + 2]]) / eyeL;
      for (let k = 0; k < 3; k++) c[k] = Math.min(1, eyes[k] * s);
      was = false;
    }
    if (!was) ch++;
    for (let k = 0; k < 3; k++) out[v * 3 + k] = c[k];
  }
  D.tint = { coat, eyes };
  groomDogHead(D, D.groom);
  return ch;
}

/** (WP-FURBRUSH) The dog head's groom context: a dog's (DOG_HEAD.breed, else the first breed), its region the head. */
export const DOG_HEAD_GROOM = { kind: 'dog', ctx: { breed: DOG_HEAD.breed ?? Object.keys(BREEDS)[0], size: 1 }, models: { BREEDS }, region: 'head' };
const lin = (c) => c.map((x) => Math.pow(x, 2.2));
export function groomDogHead(D, groom = null, doc = null) {
  const g = D?.mesh?.geometry, M = D?.sculpt;
  if (!g || !M) return 0;
  const A = g.attributes, n = M.vertices;
  // (the coat as built, kept the first time)
  D.base ??= { hair: A.aHair.array.slice(), color: A.color.array.slice(), kind: A.aKindG.array.slice() };
  const B = D.base, K = DOG_HEAD_GROOM;
  A.aHair.array.set(B.hair);
  A.color.array.set(B.color);
  A.aKindG.array.set(B.kind);
  D.groom = groom ?? null;
  let ch = 0;
  if (groom || doc) {
    const G = resolveGroom(K.kind, K.ctx, groom, K.models, doc);
    const reg = G.regions[K.region], b = groomBase(K.kind, K.ctx, K.models)[K.region]?.len ?? 0;
    const Z = coatZones(G.zones), CG = HAIR_MASK.creature.grow, bareMax = HAIR_MASK.creature.dogHead.bare;
    const f = {}, at = {}, p = [0, 0, 0], R0 = D.rest ?? M.position;
    for (let v = 0; v < n; v++) {
      p[0] = R0[v * 3];
      p[1] = R0[v * 3 + 1];
      p[2] = R0[v * 3 + 2];
      groomAt(G, reg, p, f);
      let kx = b > 0 ? f.len / b : 1, kd = reg?.dens > 0 ? f.dens / reg.dens : f.dens;
      if (Z) {
        coatAt(Z, p, at);
        if (at.z && B.hair[v * 2 + 1] < bareMax) {
          // (a zone of its own: its length where it grows, the skin under it furred, its colour)
          const R = at.z.R;
          A.aHair.array[v * 2] = R.len;
          A.aHair.array[v * 2 + 1] = Math.min(B.hair[v * 2 + 1], 0.2);
          kx = 1;
          kd = R.dens * Math.min(1, at.gz * CG.densGain);
          if (at.z.root) A.color.array.set(lin(at.z.root), v * 3);
        } else if (at.g < 1) {
          kx *= at.g ** CG.lenPow;
          kd *= Math.min(1, at.g * CG.densGain);
        }
      }
      if (f.paint > 0 && f.root) A.color.array.set(lin(f.root).map((x, k) => B.color[v * 3 + k] * (1 - f.paint) + x * f.paint), v * 3);
      if (kx !== 1 || kd !== 1) ch++;
      A.aKindG.array[v * 4] = B.kind[v * 4] * kx;
      A.aKindG.array[v * 4 + 1] = Math.max(0, Math.min(1, B.kind[v * 4 + 1] * kd));
    }
  }
  A.aHair.needsUpdate = A.color.needsUpdate = A.aKindG.needsUpdate = true;
  return ch;
}
