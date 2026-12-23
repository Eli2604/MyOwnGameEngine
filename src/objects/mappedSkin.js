/**
 * A mapped object's mesh skinned to its skeleton (FEAT-169: an object with a motion map in the Rig;
 * render/riggedObject.js buildMappedFigure). The skeleton is its rig file's (objects/rigPrep.js prepareRig: a palm's
 * trunk chain and fronds) or one made from its shape (objects/motionMap.js mappedSkeleton). Each vertex goes to:
 *
 *   - a plant of one merged mesh (a TRELLIS palm): its trunk and fronds separated by their shape again
 *     (objects/rigPrep.js separatePlant, as the rig was prepared: the same pieces, the same names), the trunk's
 *     vertices on the trunk's chain (blended across each joint), a frond's on its frond's bone;
 *   - else: the nearest bone's segment (a bone from its pivot to its children's), blended across a chain's joints.
 *
 *   boneSegments(skeleton) → [{ name, a, b, prev, next }]
 *   mappedSkin({ pos, idx }, skeleton, { parts (the rig's parts: [{ name, use, bone, bones }]), plant, painted ([{ vertex, bone, weight }]) }) →
 *     { index: Uint16Array (4 a vertex), weight: Float32Array (4 a vertex), byBone: { name: vertices }, by: 'plant' | 'nearest' }
 *
 * Pure: no three.js (the tests skin the palm's .glb in node).
 */
import { separatePlant } from './rigPrep.js';
import { objectFrameView } from '../rig/rigSkeleton.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Each bone as a segment in the object's frame (its pivots, in their parents' frames, added up): its pivot to its children's mean (an IK chain's end to its target), a leaf a point. */
export function boneSegments(skeleton) {
  skeleton = objectFrameView(skeleton);
  const bones = skeleton?.bones ?? [];
  const kids = new Map(bones.map((b) => [b.name, []]));
  for (const b of bones) if (b.parent && kids.has(b.parent)) kids.get(b.parent).push(b);
  const target = new Map((skeleton?.ik ?? []).map((c) => [c.end, c.target]));
  const base = (n) => String(n).replace(/_\d+$/, '');
  return bones.map((B) => {
    const ks = kids.get(B.name) ?? [];
    // (a chain's next bone: a child of the same name's stem, trunk_0 → trunk_1)
    const next = ks.find((k) => /_\d+$/.test(k.name) && base(k.name) === base(B.name)) ?? null;
    const prev = B.parent && /_\d+$/.test(B.name) && base(B.parent) === base(B.name) ? B.parent : null;
    // (a bone with no child goes on as far again the way it came from its parent: a top bone, a frond's)
    const pp = B.parent ? bones.find((x) => x.name === B.parent)?.pivot : null;
    const on = pp ? [2 * B.pivot[0] - pp[0], 2 * B.pivot[1] - pp[1], 2 * B.pivot[2] - pp[2]] : B.pivot;
    const end = next ? next.pivot : target.get(B.name) ?? (ks.length ? ks.reduce((s, k) => [s[0] + k.pivot[0] / ks.length, s[1] + k.pivot[1] / ks.length, s[2] + k.pivot[2] / ks.length], [0, 0, 0]) : on);
    return { name: B.name, a: B.pivot, b: end, prev, next: next?.name ?? null };
  });
}

/** Where p falls on segment s: { d (its distance), u (0–1 along it) }. */
function onSegment(p, s) {
  const ab = sub(s.b, s.a);
  const L = dot(ab, ab);
  const u = L > 1e-12 ? Math.max(0, Math.min(1, dot(sub(p, s.a), ab) / L)) : 0;
  const q = [s.a[0] + ab[0] * u, s.a[1] + ab[1] * u, s.a[2] + ab[2] * u];
  return { d: Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]), u };
}

export function mappedSkin(mesh, skeleton, { parts = [], plant = false, painted = null } = {}) {
  const P = mesh.pos, I = mesh.idx;
  const n = P.length / 3;
  const segs = boneSegments(skeleton);
  const at = new Map(segs.map((s, i) => [s.name, i]));
  const index = new Uint16Array(n * 4), weight = new Float32Array(n * 4);
  const byBone = {};
  const put = (v, list) => {
    list.sort((x, y) => y[1] - x[1]);
    const top = list.slice(0, 4);
    const sum = top.reduce((s, x) => s + x[1], 0) || 1;
    top.forEach(([b, w], k) => ((index[v * 4 + k] = b), (weight[v * 4 + k] = w / sum)));
    byBone[segs[top[0][0]].name] = (byBone[segs[top[0][0]].name] ?? 0) + 1;
  };
  // (on a set of segments: the nearest, blended with its chain's neighbours across each joint)
  const nearest = (p, among) => {
    let best = among[0], bd = Infinity, bu = 0;
    for (const k of among) {
      const r = onSegment(p, segs[k]);
      if (r.d < bd - 1e-9) (bd = r.d), (best = k), (bu = r.u);
    }
    const s = segs[best];
    const out = [];
    const wn = s.next != null && at.has(s.next) ? Math.max(0, bu - 0.5) : 0;
    const wp = s.prev != null && at.has(s.prev) ? Math.max(0, 0.5 - bu) : 0;
    out.push([best, 1 - wn - wp]);
    if (wn) out.push([at.get(s.next), wn]);
    if (wp) out.push([at.get(s.prev), wp]);
    return out;
  };
  const all = segs.map((_, i) => i);
  let by = 'nearest';
  let pieceOfVertex = null, plan = null;
  if (plant) {
    // (its trunk and fronds by their shape, as the rig was prepared: the rig's parts name its bones)
    const bend = parts.find((q) => q.use === 'bend');
    const flutters = parts.filter((q) => q.use === 'flutter');
    const chain = (bend?.bones ?? []).filter((b) => at.has(b));
    const trunkBones = chain.length ? chain : segs.filter((s) => /^trunk_\d+$/.test(s.name)).map((s) => s.name);
    const crown = at.has('crown') ? 'crown' : null;
    if (trunkBones.length && (flutters.length || crown)) {
      const sp = separatePlant(mesh, { fronds: Math.max(1, flutters.length || 6) });
      pieceOfVertex = new Int32Array(n).fill(-1);
      sp.pieces.forEach((pc, k) => {
        for (const t of pc.faces) for (let q = 0; q < 3; q++) if (pieceOfVertex[I[t * 3 + q]] < 0) pieceOfVertex[I[t * 3 + q]] = k;
      });
      plan = sp.pieces.map((pc) => {
        if (pc.name === 'Trunk') return { among: trunkBones.map((b) => at.get(b)) };
        const rp = flutters.find((q) => q.name === pc.name);
        const b = rp?.bone && at.has(rp.bone) ? rp.bone : crown;
        return b ? { among: [at.get(b)] } : { among: trunkBones.map((x) => at.get(x)) };
      });
      by = 'plant';
    }
  }
  const p = [0, 0, 0];
  for (let v = 0; v < n; v++) {
    p[0] = P[v * 3], p[1] = P[v * 3 + 1], p[2] = P[v * 3 + 2];
    const k = pieceOfVertex ? pieceOfVertex[v] : -1;
    put(v, nearest(p, k >= 0 ? plan[k].among : all));
  }
  // (weights painted where the fit is wrong, FEAT-165 motion.weights: a vertex's whole share, by its bones' names)
  const byVertex = new Map();
  for (const q of painted ?? []) if (at.has(q.bone) && q.vertex >= 0 && q.vertex < n) (byVertex.get(q.vertex) ?? byVertex.set(q.vertex, []).get(q.vertex)).push([at.get(q.bone), q.weight]);
  for (const [v, list] of byVertex) {
    index.fill(0, v * 4, v * 4 + 4);
    weight.fill(0, v * 4, v * 4 + 4);
    put(v, list);
  }
  return { index, weight, byBone, by };
}
