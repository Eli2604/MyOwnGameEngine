/**
 * Cloth garments over a person made from a picture (FEAT-472, WP-SHELLCLOTH): his body a 📦 object rigged as a person
 * (objects/humanFit.js: the shell TRELLIS made of a picture, the library's pirate), his clothes his looks' and his kit's,
 * as any person's. The numbers: src/files/rules/shellCloth.json. The figure's side: render/shellCloth.js.
 *
 * The pattern garments are draped on the average body in the operator's bind pose (sim/clothDrape.js drapeCloth, the
 * drape worker; shared with every person of the same clothes). Here they are carried onto the shell and fitted to it:
 *
 *   bindRest()                       the operator's bind skeleton (operator/rig.js BONES' places: the drape's), plain arrays
 *   shellMaps(rig, opRest)           each bone's map from the bind pose to the shell's rest (sim/clothDrape.js mapPoints'
 *                                    maps: M v + t): its turn (humanFit.js restTurns, undone), its length along the bone,
 *                                    the shell's size across it
 *   clothSkin(index, weight)         a shell mesh's skin (HUMAN_BONES' indices) as the cloth's (BONE_NAMES')
 *   shellBody(pos, idx, si, sw)      the shell as the fit's collider (sim/clothDrape.js bodyIndex, its cells wide enough
 *                                    to find cloth deep in a painted coat)
 *   fitShell(drapes, body, maps)     the drapes fitted to the shell (fitDrapes: pushed out of it to their offsets, skinned
 *                                    as its skin under them) and carried to its rest (mapPoints): drapes in its bones' frame
 *   shellCover(shell, fitted)        each shell vertex's cover 0..1 (a garment over it), feathered along its edges
 *   pokeShare(sunk, cover, fitted)   the covered paint, sunk, still through the cloth (a check)
 *   sinkShell(shell, cover, rig)     the covered paint pushed in along its normals (behind the garments in every pose)
 *   hiddenPieces(names, kinds)       a pieced shell's pieces a worn object replaces (its painted hat under the kit's)
 *   wornSpecs(gear, kitObjects, entryOf)   the kit's library objects a shell wears and how each is fitted (a belt, a hat)
 *   wornRigged(rig, shell, fitted)   the body the worn objects are fitted to (objects/pictureSteps.js clotheStep): the
 *                                    shell's points and the cloth's, each with its main bone
 *   shellCapsules(rig, maps)         his limbs' capsules for the live cloth, carried onto the shell
 *   dressArrays({ shell, rig, drapes, opRest })  all of it → { maps, fitted, cover, sunk, stats }
 *   shellDressStep(out, worn, want)  the script's dress step for the shell, checked (rules script)
 *   transferSink(pos, from, sunk, cell)  a far version of the shell (an LOD level: fewer points) sunk as the full one was,
 *                                    each point by its nearest full point's move (WP-SHELLWORLD: his far rung in the world)
 *   shellKey(man)                    what his drawn shell depends on (his shell, clothes and kit): a new key, a new build
 *
 * No three.js: node runs it (scripts/personFromPicture.mjs --shell; test/shellCloth.test.js).
 */
import RULES from '../files/rules/shellCloth.json' with { type: 'json' };
import PICTURE from '../files/rules/personFromPicture.json' with { type: 'json' };
import { BONE_NAMES, bodyIndex, bodyDepth, fitDrapes, mapPoints, bodyCapsules } from '../sim/clothDrape.js';
import { SC } from '../operator/sculpt.js';
import { HUMAN_BONES, STATURE, restTurns } from './humanFit.js';
import { normalizeGarment, garmentTagFor } from './garmentTag.js';
import { stepOf, check } from './pictureSteps.js';

export const SHELL_CLOTH = RULES;

/** The operator's bind skeleton (operator/rig.js BONES: the drape's, his arms on the rifle): { bone: [x, y, z] }. */
export function bindRest() {
  const P = SC.P;
  const R = {
    root: [0, 0, 0], hips: [0, 0.97, 0], spine: [0, 1.1, 0], chest: [0, 1.28, 0], neck: [0, 1.47, 0.005], head: [0, 1.6, 0.01],
    upperArmR: P.SR, foreArmR: SC.ARMS[0].E, handR: P.WR, upperArmL: P.SL, foreArmL: SC.ARMS[1].E, handL: P.WL,
    thighR: [-0.1, 0.95, 0], shinR: [-0.115, 0.52, 0.045], footR: [-0.125, 0.1, 0], thighL: [0.1, 0.95, 0], shinL: [0.115, 0.52, 0.045], footL: [0.125, 0.1, 0],
  };
  return Object.fromEntries(Object.entries(R).map(([k, v]) => [k, Array.from(v, Number)]));
}

const CHILD = { hips: 'spine', spine: 'chest', chest: 'neck', neck: 'head', upperArmR: 'foreArmR', foreArmR: 'handR', upperArmL: 'foreArmL', foreArmL: 'handL', thighR: 'shinR', shinR: 'footR', thighL: 'shinL', shinL: 'footL' };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (v) => Math.hypot(v[0], v[1], v[2]);

/** A unit quaternion [x, y, z, w] as a 3 × 3 matrix (row by row). */
function quatMat([x, y, z, w]) {
  return [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)];
}
const mul3 = (A, B) => {
  const C = new Array(9).fill(0);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) C[r * 3 + c] += A[r * 3 + k] * B[k * 3 + c];
  return C;
};

/**
 * Each bone's map from the operator's bind pose (opRest: bindRest's) to the shell's rest (rig: normalizeHuman's), per
 * bone of BONE_NAMES as sim/clothDrape.js mapPoints takes them: a vertex of that bone goes to M v + t. The bone's turn
 * from the operator's direction onto the shell's (humanFit.js restTurns undone, as render/fittedPerson.js poses it), its
 * length along it (the shell's bone over his), the shell's height over his across it (× rules fit.across); its joint on
 * the shell's. → { M (Float64Array 9 a bone), t (3 a bone), key, k (the scale across) }.
 */
export function shellMaps(rig, opRest = bindRest(), R = RULES) {
  const B = rig.bones;
  const k = (rig.height / STATURE) * (R.fit.across ?? 1);
  const turns = restTurns(rig, opRest);
  const M = new Float64Array(BONE_NAMES.length * 9), t = new Float64Array(BONE_NAMES.length * 3);
  BONE_NAMES.forEach((name, b) => {
    const q = turns[name] ?? [0, 0, 0, 1];
    // (its turn undone: the operator's direction onto the shell's)
    const Rm = quatMat([-q[0], -q[1], -q[2], q[3]]);
    let S = [k, 0, 0, 0, k, 0, 0, 0, k];
    const c = CHILD[name];
    if (c) {
      const d = sub(opRest[c], opRest[name]), L = len(d);
      const s = L > 1e-6 ? len(sub(B[c], B[name])) / L : k;
      const u = d.map((x) => x / (L || 1));
      S = S.map((v, i) => v + (s - k) * u[(i / 3) | 0] * u[i % 3]);
    }
    const m = mul3(Rm, S);
    const J = opRest[name], J2 = B[name];
    for (let i = 0; i < 9; i++) M[b * 9 + i] = m[i];
    for (let r = 0; r < 3; r++) t[b * 3 + r] = J2[r] - (m[r * 3] * J[0] + m[r * 3 + 1] * J[1] + m[r * 3 + 2] * J[2]);
  });
  let h = 0;
  for (const a of [M, t]) for (let i = 0; i < a.length; i++) h = (Math.imul(h, 31) + Math.round(a[i] * 1e4)) | 0;
  return { M, t, key: 's' + h, k };
}

/** A shell mesh's skin (4 a vertex, HUMAN_BONES' indices: root never weighted) as the cloth's (BONE_NAMES'). */
export function clothSkin(index, weight) {
  const n = index.length;
  const si = new Uint8Array(n), sw = new Float32Array(n);
  // (root, never weighted by humanWeights, read as the hips)
  for (let i = 0; i < n; i++) (si[i] = Math.max(0, index[i] - 1)), (sw[i] = weight[i]);
  return { si, sw };
}

/** A mesh's vertex normals (its faces' area-weighted sum). */
export function meshNormals(pos, idx, n = pos.length / 3) {
  const nrm = new Float32Array(n * 3);
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const o of [a, b, c]) (nrm[o] += nx), (nrm[o + 1] += ny), (nrm[o + 2] += nz);
  }
  for (let i = 0; i < n; i++) {
    const l = Math.hypot(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]) || 1;
    (nrm[i * 3] /= l), (nrm[i * 3 + 1] /= l), (nrm[i * 3 + 2] /= l);
  }
  return nrm;
}

/** The shell as the fit's collider: its points (its bones' frame), triangles and cloth skin (clothSkin's). */
export function shellBody(pos, idx, si, sw, R = RULES) {
  const nrm = meshNormals(pos, idx);
  return { pos, idx, nrm, si, sw, n: pos.length / 3, B: bodyIndex(pos, nrm, idx, si, sw, R.fit.cell) };
}

/**
 * The drapes (drapeCloth's, in layer order; on the average body, bind pose) fitted to the shell (shellBody's) under its
 * maps (shellMaps'): sim/clothDrape.js fitDrapes pushes each out of the shell to its offset, over the ones under it,
 * skinned as the shell's skin under it, and gives them back in the bind pose; here carried to the shell's rest by their
 * new skin (mapPoints). → drapes in the shell's bones' frame (pos, nrm; si, sw by BONE_NAMES), null where none.
 */
export function fitShell(drapes, body, maps) {
  return fitDrapes(drapes, body.B, maps).map((D) => {
    if (!D) return D;
    const pos = mapPoints(D.pos, D.si, D.sw, maps);
    return { ...D, pos, nrm: meshNormals(pos, D.idx, D.n), frame: 'shell' };
  });
}

/** A grid of points by cells of size h: (x, y, z, f(i)) over the points near. */
function pointGrid(list, h) {
  const cell = new Map();
  const key = (x, y, z) => `${x},${y},${z}`;
  list.forEach(({ pos }, g) => {
    for (let i = 0; i < pos.length / 3; i++) {
      const k = key(Math.floor(pos[i * 3] / h), Math.floor(pos[i * 3 + 1] / h), Math.floor(pos[i * 3 + 2] / h));
      const L = cell.get(k);
      if (L) L.push(g, i);
      else cell.set(k, [g, i]);
    }
  });
  return (x, y, z, f) => {
    const cx = Math.floor(x / h), cy = Math.floor(y / h), cz = Math.floor(z / h);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
      const L = cell.get(key(cx + a, cy + b, cz + c));
      if (L) for (let j = 0; j < L.length; j += 2) f(L[j], L[j + 1]);
    }
  };
}

/** Each vertex's neighbours along the mesh's edges (offsets into one list). */
function neighbours(idx, n) {
  const S = Array.from({ length: n }, () => new Set());
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    S[a].add(b).add(c), S[b].add(a).add(c), S[c].add(a).add(b);
  }
  return S.map((s) => [...s]);
}

/**
 * How far a point stands in front of the cloth over it: of each garment within reach, its vertex nearest the point, the
 * point's way along that vertex's normal (its way out), m; the least of them (behind the outermost garment there though in
 * front of a shirt under it: behind). null when no garment vertex is within reach. list: the garments ({ pos, nrm });
 * near: pointGrid's.
 */
function aheadOf(list, near, x, y, z, reach) {
  const best = new Float64Array(list.length).fill(reach * reach), at = new Int32Array(list.length).fill(-1);
  near(x, y, z, (g, j) => {
    const q = list[g].pos;
    const d = (q[j * 3] - x) ** 2 + (q[j * 3 + 1] - y) ** 2 + (q[j * 3 + 2] - z) ** 2;
    if (d < best[g]) (best[g] = d), (at[g] = j);
  });
  let a = null;
  for (let g = 0; g < list.length; g++) {
    const j = at[g];
    if (j < 0) continue;
    const q = list[g].pos, N = list[g].nrm;
    const v = (x - q[j * 3]) * N[j * 3] + (y - q[j * 3 + 1]) * N[j * 3 + 1] + (z - q[j * 3 + 2]) * N[j * 3 + 2];
    if (a == null || v < a) a = v;
  }
  return a;
}

/**
 * How covered each shell vertex is (0..1): a garment vertex within reach of it, the shell vertex no further than ahead in
 * front of it (along that garment vertex's normal: its way out); spread over feather rings along the shell's edges, a
 * half less each ring, so the sunk paint has no step at a hem. shell: { pos, idx, n }; fitted: fitShell's. → a
 * Float32Array, its front (how far each covered vertex stood in front of the cloth over it, m) kept on it.
 */
export function shellCover(shell, fitted, R = RULES) {
  const C = R.cover;
  const list = fitted.filter((D) => D?.pos?.length);
  const near = pointGrid(list, C.reach);
  const n = shell.n ?? shell.pos.length / 3, P = shell.pos;
  let cover = new Float32Array(n);
  const front = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = aheadOf(list, near, P[i * 3], P[i * 3 + 1], P[i * 3 + 2], C.reach);
    if (a != null && a <= C.ahead) (cover[i] = 1), (front[i] = Math.max(0, a));
  }
  if (C.feather > 0) {
    const nb = neighbours(shell.idx, n);
    for (let p = 0; p < C.feather; p++) {
      const next = cover.slice();
      for (let i = 0; i < n; i++) for (const j of nb[i]) if (cover[j] * 0.5 > next[i]) next[i] = cover[j] * 0.5;
      cover = next;
    }
  }
  // (how far each covered vertex stood in front of the cloth: sunk that much more, sinkShell)
  cover.front = front;
  return cover;
}

/**
 * The share of the covered shell's vertices, sunk (sinkShell's points), still in front of the cloth over them: its
 * painted clothes through the garments (0: none). fitted: fitShell's; cover: shellCover's.
 */
export function pokeShare(sunk, cover, fitted, R = RULES) {
  const list = fitted.filter((D) => D?.pos?.length);
  const near = pointGrid(list, R.cover.reach);
  let n = 0, out = 0;
  for (let i = 0; i < cover.length; i++) {
    if (!(cover[i] >= 1)) continue;
    n++;
    const a = aheadOf(list, near, sunk[i * 3], sunk[i * 3 + 1], sunk[i * 3 + 2], R.cover.reach);
    if (a != null && a > 0) out++;
  }
  return out / Math.max(1, n);
}

/** How far each shell vertex is from its main bone's axis (its girth there): si, sw by BONE_NAMES; rig the shell's. */
export function boneDistances(pos, si, sw, rig) {
  const n = pos.length / 3, out = new Float32Array(n);
  const B = rig.bones, E = rig.ends ?? {};
  const end = { head: E.headTop, handR: E.handTipR, handL: E.handTipL, footR: E.toeR, footL: E.toeL };
  const seg = BONE_NAMES.map((name) => [B[name], B[CHILD[name]] ?? end[name] ?? B[name]]);
  for (let i = 0; i < n; i++) {
    let m = 0;
    for (let k = 1; k < 4; k++) if (sw[i * 4 + k] > sw[i * 4 + m]) m = k;
    const [a, b] = seg[si[i * 4 + m]] ?? seg[0];
    const ab = sub(b, a), L = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2;
    const p = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
    const u = L > 1e-12 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1] + (p[2] - a[2]) * ab[2]) / L)) : 0;
    out[i] = Math.hypot(a[0] + ab[0] * u - p[0], a[1] + ab[1] * u - p[1], a[2] + ab[2] * u - p[2]);
  }
  return out;
}

/**
 * The shell's covered paint sunk under the garments: each vertex in along its normal by rules cover.sink (and as far as it
 * stood in front of the cloth) × its cover, at
 * most cover.maxShare of its distance from its bone's axis (a thin wrist under a cuff not pushed through itself).
 * shell: { pos, nrm, si, sw }. → its new points (a copy).
 */
export function sinkShell(shell, cover, rig, R = RULES) {
  const C = R.cover, P = shell.pos, N = shell.nrm;
  const out = Float32Array.from(P);
  const girth = boneDistances(P, shell.si, shell.sw, rig);
  for (let i = 0; i < cover.length; i++) {
    if (!(cover[i] > 0)) continue;
    const d = Math.min((C.sink + (cover.front?.[i] ?? 0)) * cover[i], C.maxShare * girth[i]);
    for (let k = 0; k < 3; k++) out[i * 3 + k] -= N[i * 3 + k] * d;
  }
  return out;
}

/** A pieced shell's pieces a worn object replaces (rules pieces: by the worn objects' kinds) → a Set of their indices. */
export function hiddenPieces(names, kinds, R = RULES) {
  const out = new Set();
  for (const kind of kinds) {
    const words = R.pieces[kind];
    if (!Array.isArray(words)) continue;
    names.forEach((nm, i) => {
      const s = String(nm ?? '').toLowerCase();
      if (words.some((w) => s.includes(w))) out.add(i);
    });
  }
  return out;
}

/**
 * The kit's library objects a shell wears and the spec each is fitted by (objects/pictureSteps.js clotheStep): his kit
 * gear's head (kitObjects.head: a hat), its accessories worn at 'body' (kitObjects.acc: a belt) and the garments of other
 * figures he wears (gear.garments); each by the picture's outfit's own spec (personFromPicture.json clothe), else by its
 * garment kind (rules worn.byKind); other kinds left off. entryOf(id) → its 📦 entry (or null). → [spec].
 */
export function wornSpecs(gear, kitObjects = {}, entryOf = () => null, R = RULES) {
  const out = [];
  const add = (id, kind0 = null) => {
    if (!id || out.some((s) => s.id === id)) return;
    const own = PICTURE.clothe.garments.find((g) => g.id === id);
    if (own) return void out.push({ ...own });
    const E = entryOf(id);
    const kind = kind0 ?? (normalizeGarment(E?.garment) ?? garmentTagFor(E?.name ?? id.split('/').pop()))?.kind;
    if (R.worn.byKind[kind]) out.push({ id, ...R.worn.byKind[kind] });
  };
  if (!gear) return out;
  if (gear.head && kitObjects.head?.[gear.head]) add(kitObjects.head[gear.head].object, 'headwear');
  for (const a of gear.acc ?? []) {
    const o = kitObjects.acc?.[a];
    if (o && o.at === 'body') add(o.object);
  }
  for (const g of gear.garments ?? []) add(g?.object);
  return out;
}

/**
 * The body the worn objects are fitted to (pictureSteps.js clotheStep's rigged): the shell's points and its garments'
 * (a belt goes round the coat he wears there), each with its main bone (HUMAN_BONES' index). shell: { pos, si, sw (by
 * BONE_NAMES) }; fitted: fitShell's.
 */
export function wornRigged(rig, shell, fitted = []) {
  const parts = [{ pos: shell.pos, si: shell.si, sw: shell.sw }, ...fitted.filter((D) => D?.pos?.length)];
  const n = parts.reduce((s, p) => s + p.pos.length / 3, 0);
  const P = new Float32Array(n * 3), main = new Uint8Array(n);
  let o = 0;
  for (const p of parts) {
    P.set(p.pos, o * 3);
    for (let i = 0; i < p.pos.length / 3; i++) {
      let m = 0;
      for (let k = 1; k < 4; k++) if (p.sw[i * 4 + k] > p.sw[i * 4 + m]) m = k;
      main[o + i] = p.si[i * 4 + m] + 1;
    }
    o += p.pos.length / 3;
  }
  return { rig, P, main };
}

/** His limbs' capsules (sim/clothDrape.js bodyCapsules, the average man's) carried onto the shell: [{ bone, a, b, r }]. */
export function shellCapsules(maps, R = RULES) {
  const at = (bone, p) => {
    const b = BONE_NAMES.indexOf(bone), M = maps.M, t = maps.t;
    return [0, 1, 2].map((r) => M[b * 9 + r * 3] * p[0] + M[b * 9 + r * 3 + 1] * p[1] + M[b * 9 + r * 3 + 2] * p[2] + t[b * 3 + r]);
  };
  return bodyCapsules().map((c) => ({ bone: c.bone, a: at(c.bone, c.a), b: at(c.bone, c.b), r: c.r * maps.k * R.live.girth }));
}

/**
 * All of it on arrays: shell { pos, idx, si, sw (clothSkin's) } in its bones' frame, rig (normalizeHuman's), drapes
 * (drapeCloth's, layer order), opRest (bindRest's). → { maps, body, fitted, cover, sunk (the shell's points, its covered
 * paint sunk), stats: { garments, vertices, inside (the share of the still cloth's vertices left inside
 * the shell as fitted), covered (the share of the shell's vertices under a garment), poke (pokeShare: the covered paint, sunk,
 * still through the cloth), pushed, maxPush } }.
 */
export function dressArrays({ shell, rig, drapes, opRest = bindRest() }, R = RULES) {
  const maps = shellMaps(rig, opRest, R);
  const body = shellBody(shell.pos, shell.idx, shell.si, shell.sw, R);
  const fitted = drapes?.length ? fitShell(drapes, body, maps) : [];
  const cover = shellCover(body, fitted, R);
  const sunk = sinkShell(body, cover, rig, R);
  let n = 0, inside = 0, pushed = 0, maxPush = 0, covered = 0;
  for (const D of fitted) {
    if (!D) continue;
    pushed += D.fit?.pushed ?? 0;
    maxPush = Math.max(maxPush, D.fit?.maxPush ?? 0);
    for (let i = 0; i < D.n; i++) {
      if (D.live?.[i] > 0) continue;
      const d = bodyDepth(body.B, D.pos[i * 3], D.pos[i * 3 + 1], D.pos[i * 3 + 2]);
      n++;
      if (d != null && d < 0) inside++;
    }
  }
  for (let i = 0; i < cover.length; i++) if (cover[i] >= 1) covered++;
  const r4 = (v) => Math.round(v * 1e4) / 1e4;
  return { maps, body, fitted, cover, sunk, stats: { garments: fitted.filter(Boolean).length, vertices: n, inside: r4(inside / Math.max(1, n)), covered: r4(covered / Math.max(1, cover.length)), poke: r4(pokeShare(sunk, cover, fitted, R)), pushed, maxPush: r4(maxPush) } };
}

/** HUMAN_BONES' index of a bone (the worn objects' bones, the shell's skin). */
export const humanBoneIndex = (name) => HUMAN_BONES.indexOf(name);

/**
 * The script's dress step for the shell (scripts/personFromPicture.mjs --shell): dressArrays' stats and the worn objects'
 * fit (pictureSteps.js clotheStep's step) checked by rules script. out: dressArrays'; worn: clotheStep's step or null;
 * want: how many garments he was given. → a step (pictureSteps.js stepOf).
 */
export function shellDressStep(out, worn, want, R = RULES) {
  const s = out.stats, C = R.script;
  const checks = [
    check('his garments draped and fitted to the shell', s.garments === want && want > 0, s.garments, `${want} (>= 1)`),
    check('the shell under his garments', s.covered >= C.coveredMin, s.covered, `>= ${C.coveredMin} of its vertices`),
    check('its painted clothes not through them (sunk)', s.poke <= C.pokeMax, s.poke, `<= ${C.pokeMax} of the covered`),
  ];
  if (worn) checks.push(...worn.checks);
  return stepOf('dress', 'The shell dressed: cloth garments fitted to it, its kit over them', { ...s, worn: worn?.numbers ?? null }, checks);
}

/**
 * A far version of the shell (an LOD level of its entry: fewer points, the same surface) sunk as the full shell was
 * (WP-SHELLWORLD: his far rung in the world, render/shellFigure.js): each of its points moved by the move of the full
 * shell's point nearest it (from → sunk, both in its bones' frame), searched in cells of cell m (rules world.sinkCell) and
 * the cells round them; a point with none that near kept. → a new Float32Array of its points.
 */
export function transferSink(pos, from, sunk, cell = RULES.world.sinkCell) {
  const out = Float32Array.from(pos);
  const n = from.length / 3;
  if (!n || !(cell > 0)) return out;
  const key = (x, y, z) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
  const grid = new Map();
  for (let i = 0; i < n; i++) {
    // (only the points that moved: the rest of the shell is no help and the search stays small)
    const dx = sunk[i * 3] - from[i * 3], dy = sunk[i * 3 + 1] - from[i * 3 + 1], dz = sunk[i * 3 + 2] - from[i * 3 + 2];
    const k = key(from[i * 3], from[i * 3 + 1], from[i * 3 + 2]);
    let L = grid.get(k);
    if (!L) grid.set(k, (L = []));
    L.push(i, dx * dx + dy * dy + dz * dz > 0 ? 1 : 0);
  }
  for (let v = 0; v < pos.length / 3; v++) {
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    const cx = Math.floor(x / cell), cy = Math.floor(y / cell), cz = Math.floor(z / cell);
    let best = -1, bd = Infinity, moved = 0;
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (let c = -1; c <= 1; c++) {
          const L = grid.get(`${cx + a},${cy + b},${cz + c}`);
          if (!L) continue;
          for (let j = 0; j < L.length; j += 2) {
            const i = L[j];
            const d = (from[i * 3] - x) ** 2 + (from[i * 3 + 1] - y) ** 2 + (from[i * 3 + 2] - z) ** 2;
            if (d < bd) (bd = d), (best = i), (moved = L[j + 1]);
          }
        }
    if (best < 0 || !moved) continue;
    for (let k = 0; k < 3; k++) out[v * 3 + k] += sunk[best * 3 + k] - from[best * 3 + k];
  }
  return out;
}

/** What a man's drawn shell depends on (his looks.shell, his clothes, his kit's gear): another key, another build. */
export function shellKey(man) {
  const id = typeof man?.looks?.shell === 'string' ? man.looks.shell : '';
  return id ? `${id}|${JSON.stringify(man.looks.cloth ?? null)}|${JSON.stringify(man.kit?.gear ?? null)}` : '';
}
