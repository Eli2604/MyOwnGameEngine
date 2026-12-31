import * as THREE from 'three';
import { wornParts, onWornReady } from '../operator/wornObjects.js';
import { TACK, tackKind, tackWorn, tackHeraldry, tackOn, fitPoint, kindAnchors, kindDrape, breedFit } from '../sim/animalTack.js';
import { BREEDS } from '../files/creatures.js';
import { matUnique } from './materials.js';
import { FUR_WIND } from './furShade.js';
import { ANIMAL_TACK } from '../ai/agentKit.js';
import { toOwn } from '../sim/animalRide.js';

/**
 * Tack drawn on animals (FEAT-461, WP-TACK; sim/animalTack.js says what each wears): each item a 📦 library object
 * (kit/tack/*: operator/wornObjects.js wornParts, the library's version, an edit in 📦 Objects included; else its file),
 * its pieces named "<name> @<bone>" (several bones "@a~b": blended by their distance) and "(small)" (its full level
 * only), skinned to the creature's own skeleton:
 *
 *  - a dog (render/dogs.js): its parts' nodes (body, neck, head) the bones, each piece authored in its node's frame on the
 *    shepherd at size 1, fitted to its breed and size (dogFit: its scale; about the node's axis, its neck or chest by the
 *    breed and grown by its fur, src/files/rules/animalTack.json kinds.dog.fit);
 *  - a horse (render/beasts.js): its figure's skeleton, each piece in its bind pose (its root scaled by its size);
 *  - an elephant (FEAT-480): its howdah likewise, its seats' anchors published in its own frame too (e.tackLocal: its
 *    riders follow its gait, sim/animalRide.js);
 *  - cattle and goats (WP-TACK3): the horse's objects (and a collar of their own, kit/tack/beast-collar, made on the horse)
 *    fitted to their own body by its measures (sim/animalTack.js fitPoint: the spine's chain and the hide's cross-sections,
 *    src/files/rules/animalTackFit.json), each vertex moved once (its geometry shared by every creature of the species),
 *    skinned to their own skeleton as a horse's.
 *
 * One SkinnedMesh per item and material (its geometry shared by every creature of the same fit: GEOS), under the
 * creature's root. By its rung (rules lod): its level (0 its full mesh and small pieces, 1 its lod1.glb), shadows near
 * only, past an item's far m not drawn; the lead's strap and the resting reins not drawn while their line is
 * (e.tackLine: sim/animalTack.js draws them as lines of the one line simulation). Each frame it is drawn the anchors'
 * posed places are put on the creature (e.tackPose: the leash's ring, the bit's rings, the rider's hands, the withers),
 * for the simulation's lines to hang from; and its body's proxy, the rules' drape capsules where its bones carry them
 * (e.tackDrape: [ax, ay, az, bx, by, bz] each, WP-TACK3), for those lines to drape over.
 *
 * A knight's horse cloth (FEAT-465: the barding, the caparison; kit.json kitObjects.animalCloth heraldic): in its rider's
 * colours and device (sim/animalTack.js tackHeraldry; heraldryTexture: a tile of the field, the device in the charge's
 * colour, a band along the hem, repeated round it), its baked drape close and near and its lod1 far (rules lod
 * clothLevel); at the close rung within lod.cloth.within m, at most lod.cloth.max horses at once, simulated: the one line
 * simulation's cloth the people's clothes are (sim/clothDrape.js LiveCloth over the drape's edges and bends, its points
 * below liveFrom free and tethered to where its bones carry them, the horse's body and legs its capsules, the wind), drawn
 * by a plain mesh in the skinned one's place (liveCloth).
 *
 *   wearTack(F, e)                  its tack (again when what it wears changes) → the state or null
 *   updateTack(F, e, { rung, dist }) each frame, after its pose
 *   dropTack(F)                     taken off (its meshes out of its root)
 *   heraldryTexture(H)              a heraldic cloth's tile (sim/animalTack.js tackHeraldry's H) → CanvasTexture or null
 *   clothDrapeOf(geo)               a cloth mesh's drape for the live cloth (its edges, bends, free points)
 *   tackClothLive(F)                its cloth simulated now; clothReady() its modules read (tests)
 *   publishHands(f, m, { rung, now, space })  a man's posed hands for the lead or reins he holds (render/enemies.js;
 *                                   WP-TACKREINS: at the close rung, m.handPose; else none)
 *   tackPiece(name)                 → { label, bones: [..], small }
 *   dogFit(bone, breed, s)          → Matrix4 (a dog's piece fitted to its breed and size)
 */
const IDENT = new THREE.Matrix4();
let VERSION = 0;
onWornReady(() => VERSION++);
/** The fitted geometries, by object, its revision and level, the fit and the part (shared by every creature fitted alike). */
const GEOS = new Map();
const GEOS_MAX = 400;

/** A piece's name: its label, its bones, small. */
export function tackPiece(name) {
  const m = /^(.*?)(?:\s+@([\w~]+))?(\s+\(small\))?$/.exec(String(name ?? ''));
  return { label: m[1], bones: m[2] ? m[2].split('~') : [], small: !!m[3] };
}

/** A dog's breed's fur (m, its coat's length). */
const furOf = (breed) => (BREEDS[breed] ?? BREEDS.shepherd).fur ?? 0.03;
/**
 * A dog's piece on a node (body, neck, head) fitted to its breed at scale s (its withers over the shepherd's × its size):
 * the shepherd's at size 1 scaled by s, grown about the node's axis (its z, through the rules' centre) by its breed's neck
 * or chest and its fur (furK of its length: the collar sits in the coat). → Matrix4.
 */
export function dogFit(bone, breed, s) {
  const K = TACK.kinds.dog;
  const f = K.fit[bone] ?? K.fit.neck;
  // (the rules' breeds, else by its build: every breed, WP-TACK3)
  const by = breedFit(breed)[f.by] ?? 1;
  const k = (f.R * s * by + furOf(breed) * f.furK) / (f.R * s);
  const [cx, cy] = f.centre;
  return new THREE.Matrix4().makeTranslation(cx * s, cy * s, 0).multiply(new THREE.Matrix4().makeScale(s * k, s * k, s)).multiply(new THREE.Matrix4().makeTranslation(-cx, -cy, 0));
}

/** The creature's bones for its tack: [{ name, o (the Object3D posed), bind (Vector3 | null) }] and its skeleton. */
function bonesOf(F, kind) {
  if (kind === 'dog') {
    const list = TACK.kinds.dog.bones.map((n) => ({ name: n, o: F[n], bind: null })).filter((b) => b.o);
    return { list, skeleton: new THREE.Skeleton(list.map((b) => b.o), list.map(() => new THREE.Matrix4())), own: true };
  }
  const sk = F.skeleton;
  const pos = new Map((F.T?.bones ?? []).map((b) => [b.name, b.pos]));
  const list = sk.bones.map((o) => ({ name: o.name, o, bind: pos.has(o.name) ? new THREE.Vector3(...pos.get(o.name)) : null }));
  return { list, skeleton: sk, own: false };
}

/** A part's geometry fitted and skinned: positions (a dog's: its fit; a horse's: as they are), its bones' weights. */
function fitPart(part, piece, S, F) {
  const src = part.geometry;
  const g = new THREE.BufferGeometry();
  const P = src.attributes.position, N = src.attributes.normal, U = src.attributes.uv;
  // (its own vertices: the part's index into its shared points)
  const I = src.index ? src.index.array : null;
  const used = I ? [...new Set(I)].sort((a, b) => a - b) : Array.from({ length: P.count }, (_, i) => i);
  const remap = new Map(used.map((v, k) => [v, k]));
  const n = used.length;
  const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  const idx = I ? Uint32Array.from(I, (v) => remap.get(v)) : null;
  const names = piece.bones.length ? piece.bones : [S.kind === 'dog' ? 'neck' : 'body'];
  const bi = names.map((b) => S.bones.list.findIndex((q) => q.name === b)).filter((k) => k >= 0);
  if (!bi.length) bi.push(0);
  const M = S.kind === 'dog' ? dogFit(names[0], S.breed, S.s) : null;
  const NM = M ? new THREE.Matrix3().getNormalMatrix(M) : null;
  // (a kind fitted like the horse, WP-TACK3: each vertex onto its own body by its measures, its normal by the fit's change)
  const fitted = S.kind !== 'dog' && !!TACK.kinds[S.kind]?.like;
  const eps = TACK.fit.nrm;
  const v = new THREE.Vector3(), nv = new THREE.Vector3();
  for (let k = 0; k < n; k++) {
    const i = used[k];
    v.fromBufferAttribute(P, i);
    if (N) nv.fromBufferAttribute(N, i);
    else nv.set(0, 1, 0);
    if (M) v.applyMatrix4(M), nv.applyMatrix3(NM).normalize();
    if (fitted) {
      const a = fitPoint(S.kind, [v.x, v.y, v.z]);
      const b = fitPoint(S.kind, [v.x + nv.x * eps, v.y + nv.y * eps, v.z + nv.z * eps]);
      v.set(a[0], a[1], a[2]);
      nv.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      if (nv.lengthSq() > 1e-14) nv.normalize();
      else if (N) nv.fromBufferAttribute(N, i);
    }
    pos.set([v.x, v.y, v.z], k * 3);
    nrm.set([nv.x, nv.y, nv.z], k * 3);
    if (U) uv.set([U.getX(i), U.getY(i)], k * 2);
    // (on one bone; on several (a horse's '@a~b'): the nearest two by distance in the bind pose, weighted 1/d²)
    if (bi.length === 1 || S.kind === 'dog') {
      si[k * 4] = bi[0];
      sw[k * 4] = 1;
    } else {
      const w = bi.map((b) => {
        const B = S.bones.list[b].bind;
        return { b, w: B ? 1 / (v.distanceToSquared(B) + 1e-4) : 0 };
      }).sort((a, c) => c.w - a.w).slice(0, 2);
      const sum = w.reduce((a, c) => a + c.w, 0) || 1;
      w.forEach((q, j) => ((si[k * 4 + j] = q.b), (sw[k * 4 + j] = q.w / sum)));
    }
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  if (idx) g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}
/** Geometries of one material joined (their indices moved along). */
function joined(geos) {
  if (geos.length === 1) return geos[0];
  const g = new THREE.BufferGeometry();
  let nv = 0, ni = 0;
  for (const q of geos) (nv += q.attributes.position.count), (ni += q.index ? q.index.count : q.attributes.position.count);
  for (const [name, size, Arr] of [['position', 3, Float32Array], ['normal', 3, Float32Array], ['uv', 2, Float32Array], ['skinIndex', 4, Uint16Array], ['skinWeight', 4, Float32Array]]) {
    const a = new Arr(nv * size);
    let o = 0;
    for (const q of geos) a.set(q.attributes[name].array, o), (o += q.attributes[name].array.length);
    g.setAttribute(name, name === 'skinIndex' ? new THREE.Uint16BufferAttribute(a, size) : new THREE.BufferAttribute(a, size));
  }
  const idx = new Uint32Array(ni);
  let o = 0, base = 0;
  for (const q of geos) {
    const c = q.attributes.position.count;
    if (q.index) for (let i = 0; i < q.index.count; i++) idx[o++] = q.index.array[i] + base;
    else for (let i = 0; i < c; i++) idx[o++] = base + i;
    base += c;
  }
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

/* ─────────────── a heraldic cloth's look (FEAT-465) ─────────────── */
const HTEX = new Map(), HMAT = new Map();
/**
 * A heraldic cloth's tile (the rules' heraldry): the field, the device in the charge's colour (its middle mid m above the
 * hem), a band of the charge along the hem (trim m), tile m across and height m up; repeated round the cloth. Its rows from
 * the hem (the canvas's top: the cloth's uv v runs 1 at its hem, as the file has it) up. null without a page.
 */
export function heraldryTexture(H) {
  if (HTEX.has(H.key)) return HTEX.get(H.key);
  const R = TACK.heraldry;
  const c = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  const ctx = c?.getContext?.('2d');
  if (!ctx) return HTEX.set(H.key, null), null;
  const W = R.px, Hc = Math.round((R.px * R.height) / R.tile);
  c.width = W;
  c.height = Hc;
  ctx.fillStyle = H.field;
  ctx.fillRect(0, 0, W, Hc);
  ctx.fillStyle = H.charge;
  ctx.strokeStyle = H.charge;
  const cx = W / 2, cy = (R.mid / R.height) * Hc, D = W * 0.6;
  switch (H.device) {
    case 'cross':
      ctx.fillRect(cx - D * 0.11, cy - D / 2, D * 0.22, D);
      ctx.fillRect(cx - D / 2, cy - D * 0.11, D, D * 0.22);
      break;
    case 'saltire':
      ctx.lineWidth = D * 0.18;
      ctx.beginPath();
      ctx.moveTo(cx - D / 2, cy - D / 2);
      ctx.lineTo(cx + D / 2, cy + D / 2);
      ctx.moveTo(cx + D / 2, cy - D / 2);
      ctx.lineTo(cx - D / 2, cy + D / 2);
      ctx.stroke();
      break;
    case 'pale':
      ctx.fillRect(cx - D * 0.17, cy - D * 0.75, D * 0.34, D * 1.5);
      break;
    case 'fess':
      ctx.fillRect(0, cy - D * 0.15, W, D * 0.3);
      break;
    case 'chevron':
      ctx.lineWidth = D * 0.18;
      ctx.lineJoin = 'miter';
      ctx.beginPath();
      ctx.moveTo(cx - D / 2, cy - D * 0.3);
      ctx.lineTo(cx, cy + D * 0.3);
      ctx.lineTo(cx + D / 2, cy - D * 0.3);
      ctx.stroke();
      break;
    case 'roundel':
      ctx.beginPath();
      ctx.arc(cx, cy, D * 0.32, 0, Math.PI * 2);
      ctx.fill();
      break;
    default:
  }
  // the band along the hem, a darker line at its edge
  const t = (R.trim / R.height) * Hc;
  ctx.fillRect(0, 0, W, t);
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(0, t, W, Math.max(1, t * 0.12));
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = true;
  tex.anisotropy = 8;
  HTEX.set(H.key, tex);
  return tex;
}
/** A heraldic cloth's material: the library's fabric (its kind) with the tile over it, both sides; one per colours and device. */
function heraldryMaterial(base, H) {
  const k = `${base.userData?.matKind ?? 'fabric'}|${H.key}`;
  let m = HMAT.get(k);
  if (!m) {
    const map = heraldryTexture(H);
    m = matUnique(base.userData?.matKind ?? 'fabric', { color: map ? '#ffffff' : H.field, ...(map ? { map } : {}), side: THREE.DoubleSide });
    m.name = `tack:heraldry:${H.key}`;
    HMAT.set(k, m);
  }
  return m;
}

/** Its tack (see the top): built again when what it wears, its breed, its size or its cloth's colours change. → the state or null. */
export function wearTack(F, e) {
  const kind = tackKind(e);
  if (!F || !kind || (kind !== 'dog' && !F.skeleton)) return dropTack(F), null;
  const worn = tackWorn(e);
  const s = kind === 'dog' ? F.s ?? 1 : 1;
  const fit = kind === 'dog' ? `${e.breed}|${s.toFixed(3)}` : `${F.T?.sp ?? e.species}`;
  const her = worn.some((t) => t.heraldic) ? tackHeraldry(e) : null;
  const key = worn.map((t) => t.key + ':' + t.object).join(',') + '|' + fit + (her ? '|' + her.key : '');
  if (F.tack?.key === key) return F.tack;
  dropTack(F);
  if (!worn.length) return null;
  const bones = bonesOf(F, kind);
  F.tack = { key, kind, worn, fit, breed: e.breed, s, bones, her, meshes: [], level: -1, version: -1, pending: false };
  return F.tack;
}

/** Its meshes at a level (each item's parts by material; the lead's strap and the reins marked as drawn by their line; a cloth at its own). */
function build(F, S, level, clothLevel = level) {
  for (const m of S.meshes) F.root.remove(m.mesh);
  dropLive(F, S);
  S.meshes = [];
  S.pending = false;
  const sphere = F.merged?.[0]?.boundingSphere ?? (F.T?.radius ? new THREE.Sphere(new THREE.Vector3(0, F.T.radius * 0.4, 0), F.T.radius) : null);
  for (const t of S.worn) {
    const lv = t.table === 'cloth' ? clothLevel : level;
    const W = (lv > 0 ? wornParts(t.object, { level: lv }) : null) ?? wornParts(t.object);
    if (!W?.parts?.length) {
      S.pending = true; // (its file or the library's version still coming: built again when it is in)
      continue;
    }
    const groups = new Map();
    for (const part of W.parts) {
      const piece = tackPiece(part.name);
      if (piece.small && lv > 0) continue;
      const strap = (t.key === 'leash' && !/hook/i.test(piece.label)) || t.key === 'reins';
      const gk = `${t.object}|${W.source}|${W.rev}|${W.level}|${S.fit}|${part.name}`;
      let g = GEOS.get(gk);
      if (!g) {
        g = fitPart(part, piece, S, F);
        GEOS.set(gk, g);
        while (GEOS.size > GEOS_MAX) GEOS.delete(GEOS.keys().next().value);
      }
      // (a heraldic cloth in its rider's colours and device)
      const material = t.heraldic && S.her ? heraldryMaterial(part.material, S.her) : part.material;
      const key = `${material.uuid}|${strap ? 1 : 0}`;
      const G = groups.get(key) ?? groups.set(key, { material, strap, geos: [] }).get(key);
      G.geos.push(g);
    }
    for (const G of groups.values()) {
      const mesh = new THREE.SkinnedMesh(joined(G.geos), G.material);
      mesh.bind(S.bones.skeleton, IDENT);
      mesh.name = `tack:${t.key}`;
      mesh.receiveShadow = true;
      if (sphere) mesh.boundingSphere = sphere.clone();
      mesh.userData.tack = t.key;
      F.root.add(mesh);
      S.meshes.push({ mesh, item: t.key, far: t.far, strap: G.strap, cloth: t.table === 'cloth' && t.heraldic, level: lv });
    }
  }
  S.level = level;
  S.clothLevel = clothLevel;
  S.version = VERSION;
}

/* ─────────────── a horse cloth simulated close (FEAT-465) ─────────────── */
let CD = null; // (sim/clothDrape.js and sim/clothPattern.js: read when a cloth is first simulated)
let CD_ASKED = false;
const clothModules = () => {
  if (!CD && !CD_ASKED) {
    CD_ASKED = true;
    Promise.all([import('../sim/clothDrape.js'), import('../sim/clothPattern.js')]).then(([D, P]) => (CD = { LiveCloth: D.LiveCloth, CLOTH_MATERIALS: P.CLOTH_MATERIALS })).catch(() => {});
  }
  return CD;
};
/** (the horses whose cloth is simulated now: at most the rules' lod.cloth.max) */
const LIVE_ON = new Set();
/** The modules (tests: at once). */
export async function clothReady() {
  clothModules();
  const [D, P] = await Promise.all([import('../sim/clothDrape.js'), import('../sim/clothPattern.js')]);
  CD ??= { LiveCloth: D.LiveCloth, CLOTH_MATERIALS: P.CLOTH_MATERIALS };
  return CD;
}

/**
 * A cloth mesh's drape for the live cloth (sim/clothDrape.js LiveCloth's D): its points in the bind pose, its edges and the
 * bends across them (as sim/garmentFit.js makes a fitted garment's), its points free below the rules' liveFrom.
 */
export function clothDrapeOf(geo) {
  const C = TACK.lod.cloth;
  const P = geo.attributes.position.array, n = P.length / 3;
  const idx = geo.index ? Uint32Array.from(geo.index.array) : Uint32Array.from({ length: n }, (_, i) => i);
  const live = new Float32Array(n);
  for (let i = 0; i < n; i++) live[i] = Math.min(1, Math.max(0, (C.liveFrom - P[i * 3 + 1]) / C.liveFade)) * C.liveMax;
  const E = new Map(), opp = new Map(), bendsTmp = [];
  for (let t = 0; t + 2 < idx.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = idx[t + k], b = idx[t + ((k + 1) % 3)], c = idx[t + ((k + 2) % 3)];
      if (a === b) continue;
      const key = a < b ? a * n + b : b * n + a;
      if (!E.has(key)) E.set(key, [Math.min(a, b), Math.max(a, b)]);
      const o = opp.get(key);
      if (o === undefined) opp.set(key, c);
      else if (o !== -1) bendsTmp.push(o, c), opp.set(key, -1);
    }
  const len = (a, b) => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);
  const edges = new Uint32Array(E.size * 2), rest = new Float32Array(E.size);
  let e = 0;
  for (const [a, b] of E.values()) (edges[e * 2] = a), (edges[e * 2 + 1] = b), (rest[e] = len(a, b)), e++;
  const bends = Uint32Array.from(bendsTmp), bendRest = new Float32Array(bends.length / 2);
  for (let k = 0; k < bendRest.length; k++) bendRest[k] = len(bends[k * 2], bends[k * 2 + 1]);
  return { n, pos: Float32Array.from(P), idx, live, edges, rest, bends, bendRest, off: C.off, pin: null };
}

const _cm = new THREE.Matrix4(), _cv = new THREE.Vector3(), _ci = new THREE.Matrix4();
/** The horse's capsules (the rules' lod.cloth.capsules) where its bones are now: [{ a, b, r }] (world). */
function capsulesNow(S, bm, size) {
  const B = new Map(S.bones.list.map((b, k) => [b.name, { k, bind: b.bind }]));
  const out = [];
  for (const c of TACK.lod.cloth.capsules) {
    const b = B.get(c.bone);
    if (!b) continue;
    const a = c.a ?? b.bind?.toArray(), z = c.b ?? B.get(c.to)?.bind?.toArray();
    if (!a || !z) continue;
    _cm.fromArray(bm, b.k * 16);
    out.push({ a: _cv.fromArray(a).applyMatrix4(_cm).toArray(), b: _cv.fromArray(z).applyMatrix4(_cm).toArray(), r: c.r * size });
  }
  return out;
}

/** A cloth mesh simulated this frame (its live mesh drawn in the skinned one's place); false: not yet (its modules coming). */
function stepLive(F, S, m, size) {
  const M = clothModules();
  if (!M) return false;
  const L = (m.live ??= { D: clothDrapeOf(m.mesh.geometry), sim: null, mesh: null, skinned: null, at: 0, off: true });
  const D = L.D;
  L.sim ??= new M.LiveCloth(D);
  if (!L.mesh) {
    const src = m.mesh.geometry, g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(D.n * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(D.n * 3), 3));
    if (src.attributes.uv) g.setAttribute('uv', src.attributes.uv);
    g.setIndex(src.index);
    const lm = new THREE.Mesh(g, m.mesh.material);
    lm.name = `tack:${m.item}:live`;
    lm.frustumCulled = false;
    lm.receiveShadow = true;
    lm.matrixAutoUpdate = false;
    lm.userData.tack = m.item;
    L.mesh = lm;
    L.skinned = new Float32Array(D.n * 3);
  }
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const dt = L.off ? 0 : Math.min(0.05, (now - L.at) / 1000);
  L.at = now;
  // its skinned place on the CPU (its bones' matrices, world)
  F.root.updateWorldMatrix(true, true);
  S.bones.skeleton.update();
  const bm = S.bones.skeleton.boneMatrices;
  const P = D.pos, Sk = L.skinned, si = m.mesh.geometry.attributes.skinIndex.array, sw = m.mesh.geometry.attributes.skinWeight.array;
  for (let i = 0; i < D.n; i++) {
    let x = 0, y = 0, z = 0;
    const px = P[i * 3], py = P[i * 3 + 1], pz = P[i * 3 + 2];
    for (let k = 0; k < 4; k++) {
      const w = sw[i * 4 + k];
      if (w <= 0) continue;
      const o = si[i * 4 + k] * 16;
      x += w * (bm[o] * px + bm[o + 4] * py + bm[o + 8] * pz + bm[o + 12]);
      y += w * (bm[o + 1] * px + bm[o + 5] * py + bm[o + 9] * pz + bm[o + 13]);
      z += w * (bm[o + 2] * px + bm[o + 6] * py + bm[o + 10] * pz + bm[o + 14]);
    }
    Sk[i * 3] = x;
    Sk[i * 3 + 1] = y;
    Sk[i * 3 + 2] = z;
  }
  // (coming back to it: laid where its bones carry it again, not where it was left; stepped from the next frame)
  const C = TACK.lod.cloth, Wd = FUR_WIND.value;
  let pos = Sk;
  if (L.off) L.sim.reset(Sk), (L.off = false);
  else if (dt > 0) pos = L.sim.step(dt, Sk, capsulesNow(S, bm, size), [Wd.x * C.wind, Wd.y * C.wind, Wd.z * C.wind, Wd.w], { iters: C.iters, sub: C.sub, mat: M.CLOTH_MATERIALS[C.material] ?? M.CLOTH_MATERIALS.wool });
  else if (L.sim.pos) pos = L.sim.pos;
  const lm = L.mesh;
  if (lm.parent !== F.root) F.root.add(lm);
  _ci.copy(F.root.matrixWorld).invert();
  const pa = lm.geometry.attributes.position, e = _ci.elements;
  for (let i = 0; i < D.n; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    pa.array[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12];
    pa.array[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
    pa.array[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
  }
  pa.needsUpdate = true;
  lm.geometry.computeVertexNormals();
  lm.matrix.identity();
  lm.updateMatrixWorld(true);
  return true;
}
/** Its cloth back to its baked drape (its live mesh out, its place among the simulated given up). */
function dropLive(F, S, keep = false) {
  for (const m of S?.meshes ?? []) {
    if (!m.live) continue;
    if (m.live.mesh?.parent) m.live.mesh.parent.remove(m.live.mesh);
    m.live.off = true;
    if (!keep) m.live = null;
  }
  LIVE_ON.delete(S);
}
/** Is its cloth simulated now (tests, the bench)? */
export const tackClothLive = (F) => !!F?.tack && LIVE_ON.has(F.tack);

const _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _t = new THREE.Matrix4();
/** A point on a bone of its kind's frame where its bone carries it now (world) into P, or false (no such bone). */
function posedOn(S, bone, at, P, k = 0) {
  const B = S.bones.list.find((b) => b.name === bone);
  if (!B) return false;
  B.o.updateWorldMatrix(true, false);
  if (S.kind === 'dog') _m.multiplyMatrices(B.o.matrixWorld, dogFit(bone, S.breed, S.s));
  else _m.copy(B.o.matrixWorld).multiply(_t.makeTranslation(-(B.bind?.x ?? 0), -(B.bind?.y ?? 0), -(B.bind?.z ?? 0)));
  _v.set(at[0], at[1], at[2]).applyMatrix4(_m);
  P[k] = _v.x;
  P[k + 1] = _v.y;
  P[k + 2] = _v.z;
  return true;
}
/** The anchors' posed places on the creature (its bones' last world matrices, brought up to date), and its drape's capsules. */
function publish(F, S, e) {
  const A = kindAnchors(S.kind);
  if (!A) return;
  const seats = S.worn.some((t) => ANIMAL_TACK[t.key]?.seats);
  const out = (e.tackPose ??= {});
  for (const [name, a] of Object.entries(A)) {
    if (name === '_' || !a?.at) continue;
    const P = (out[name] ??= [0, 0, 0]);
    if (!posedOn(S, a.bone, a.at, P)) continue;
    // (a seat's anchor, FEAT-480: in its own frame as well, its riders put on it however it has moved since)
    if (seats && e.p) (e.tackLocal ??= {})[name] = toOwn(e, P);
  }
  // (its body's proxy for its lines to drape over, while one is drawn: WP-TACK3, sim/animalTack.js drapeOf)
  if (!e.tackLine) return;
  const D = kindDrape(S.kind);
  const Q = (e.tackDrape ??= []);
  Q.length = D.length;
  for (let i = 0; i < D.length; i++) {
    const q = (Q[i] ??= [0, 0, 0, 0, 0, 0]);
    if (!posedOn(S, D[i].a.bone, D[i].a.at, q, 0) || !posedOn(S, D[i].b.bone, D[i].b.at, q, 3)) Q[i] = null;
  }
}

/** Each frame, after its pose (see the top). rung: its rung (0 close); dist: from the eye (m). */
export function updateTack(F, e, { rung = 0, dist = 0 } = {}) {
  const S = F?.tack;
  if (!S) return;
  const L = TACK.lod;
  const level = L.level[Math.min(rung, L.level.length - 1)] ?? 0;
  const clothLevel = L.clothLevel[Math.min(rung, L.clothLevel.length - 1)] ?? level;
  if (S.level !== level || S.clothLevel !== clothLevel || S.version !== VERSION || (S.pending && S.version !== VERSION)) build(F, S, level, clothLevel);
  else if (S.pending && S.tries !== VERSION) (S.tries = VERSION), build(F, S, level, clothLevel);
  const size = e.size ?? 1;
  const line = !!e.tackLine;
  const shadow = L.shadow.includes(rung);
  // (its cloth simulated: the close rung, within the rules' reach, a place among the few; else its baked drape)
  const C = L.cloth;
  const wantLive = S.kind === 'horse' && rung === 0 && dist <= C.within * size && !e.dead && S.meshes.some((m) => m.cloth);
  const live = wantLive && (LIVE_ON.has(S) || LIVE_ON.size < C.max);
  if (live) LIVE_ON.add(S);
  else if (LIVE_ON.has(S) || S.meshes.some((m) => m.live && !m.live.off)) dropLive(F, S, true);
  for (const m of S.meshes) {
    let vis = (m.far == null || dist <= m.far * size) && !(m.strap && line);
    if (m.cloth && live && vis && stepLive(F, S, m, size)) {
      m.live.mesh.visible = true;
      m.live.mesh.castShadow = shadow;
      vis = false;
    }
    m.mesh.visible = vis;
    m.mesh.castShadow = vis && shadow;
  }
  // (only where a line hangs from it, or will: the simulation reads them)
  if (S.worn.some((t) => t.key === 'leash' || t.key === 'reins' || ANIMAL_TACK[t.key]?.seats) || tackOn(e, 'leash')) publish(F, S, e);
}

const _hw = new THREE.Vector3(), _fw = new THREE.Vector3();
/**
 * A man's posed hands put on him for the lines he holds (WP-TACKREINS; render/enemies.js, after his pose): while he holds
 * a lead or the reins, led or ridden (sim/animalTack.js m.tackHold) and his figure is at a rung up to the rules'
 * hand.posed.rung, m.handPose = { L, R, t } (his hand bones as his clip and IK pose them, the grip hand.posed.grip m on
 * past the wrist along the forearm; in the simulation's frame: space's, the scene's; t the world's time); else taken off
 * (the lines hang from the rules' estimate and the fixed anchors: detail by distance).
 */
export function publishHands(f, e, { rung = 0, now = 0, space = null } = {}) {
  if (!e) return;
  const P = TACK.hand.posed;
  const holds = (e.tackHold ?? -Infinity) >= now;
  const B = f?.bones;
  if (!holds || e.dead || rung > P.rung || !B?.handL || !B?.handR) {
    if (e.handPose) e.handPose = null;
    return;
  }
  const out = (e.handPose ??= { L: [0, 0, 0], R: [0, 0, 0], t: now });
  for (const [k, hand, fore] of [['L', B.handL, B.foreArmL], ['R', B.handR, B.foreArmR]]) {
    hand.getWorldPosition(_hw);
    if (fore) {
      fore.getWorldPosition(_fw);
      const d = _hw.distanceTo(_fw);
      if (d > 1e-4) _hw.addScaledVector(_fw.sub(_hw).multiplyScalar(-1 / d), P.grip);
    }
    if (space) space.worldToLocal(_hw);
    const q = out[k];
    q[0] = _hw.x;
    q[1] = _hw.y;
    q[2] = _hw.z;
  }
  out.t = now;
}

/** Taken off: its meshes out of its root (their geometries shared, kept), a dog's own skeleton disposed. */
export function dropTack(F) {
  const S = F?.tack;
  if (!S) return;
  for (const m of S.meshes) F.root.remove(m.mesh);
  dropLive(F, S);
  if (S.bones.own) S.bones.skeleton.dispose();
  F.tack = null;
}
