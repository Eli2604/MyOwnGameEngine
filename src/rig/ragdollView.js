/**
 * A ragdoll drawn (FEAT-203, the Rig workbench's View › Physics parts; FEAT-173): its bodies (a capsule as its two
 * end rings and four lines along it, a box as its twelve edges, a ball as three rings) and its joints (a ball
 * joint's swing cone about its axis, a hinge's arc from its lower to its upper limit), in the rest pose or where
 * the ragdoll has them now. Pure: line segments as flat [x, y, z, x, y, z, …] numbers, in the frame the bone
 * frames are given in (rig/rigBench.js maps them to the stage).
 *
 *   ragdollLines(spec, bones?, { joints: true, ring: 10 }) → { bodies: number[], joints: number[] }
 *   restBones(spec) → Map(bone → { position, quaternion })   (every bone at its rest position, unturned)
 *   ragdollSummary(spec) → { bodies, joints, kg, parts: [{ name, bone, shape, size, kg, parent, joint }] }
 */
import { qrot, qaxis } from '../physics/math.js';

const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** Two unit vectors at right angles to n (and to each other). */
function basis(n) {
  const t = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = norm(cross(n, t));
  return [u, cross(n, u)];
}

/** Every bone of the spec at its rest position, unturned (the rest pose). */
export function restBones(spec) {
  const B = new Map();
  for (const p of spec.parts) B.set(p.bone, { position: (spec.rest[p.bone] ?? p.center ?? mid(p)).slice(), quaternion: [0, 0, 0, 1] });
  return B;
}
const mid = (p) => (p.a ? [(p.a[0] + p.b[0]) / 2, (p.a[1] + p.b[1]) / 2, (p.a[2] + p.b[2]) / 2] : [0, 0, 0]);

/** The bodies and the joints' cones and arcs as line segments (see the top). */
export function ragdollLines(spec, bones = null, { joints = true, ring = 10 } = {}) {
  const B = bones ?? restBones(spec);
  const out = { bodies: [], joints: [] };
  const seg = (arr, a, b) => arr.push(a[0], a[1], a[2], b[0], b[1], b[2]);
  const frameOf = (p) => B.get(p.bone);
  // a point given in the rest frame, carried by its bone's frame now
  const toNow = (p, x) => {
    const F = frameOf(p);
    const r = spec.rest[p.bone] ?? p.center ?? mid(p);
    return add(F.position, qrot([0, 0, 0], F.quaternion, sub(x, r)));
  };
  const circle = (arr, c, n, r) => {
    const [u, v] = basis(n);
    let prev = null;
    for (let i = 0; i <= ring; i++) {
      const t = (i / ring) * Math.PI * 2;
      const q = add(add(c, u, r * Math.cos(t)), v, r * Math.sin(t));
      if (prev) seg(arr, prev, q);
      prev = q;
    }
  };
  for (const p of spec.parts) {
    if (!frameOf(p)) continue;
    if (p.box) {
      const h = p.box, c = p.center;
      const C = [];
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) C.push(toNow(p, [c[0] + sx * h[0], c[1] + sy * h[1], c[2] + sz * h[2]]));
      for (const [i, j] of [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]) seg(out.bodies, C[i], C[j]);
    } else if (p.sphere) {
      const c = toNow(p, p.center);
      for (const n of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) circle(out.bodies, c, n, p.sphere);
    } else {
      const a = toNow(p, p.a), b = toNow(p, p.b);
      const n = norm(sub(b, a));
      circle(out.bodies, a, n, p.radius);
      circle(out.bodies, b, n, p.radius);
      const [u, v] = basis(n);
      for (const d of [u, v, u.map((x) => -x), v.map((x) => -x)]) seg(out.bodies, add(a, d, p.radius), add(b, d, p.radius));
    }
  }
  if (!joints) return out;
  const byName = Object.fromEntries(spec.parts.map((p) => [p.name, p]));
  for (const p of spec.parts) {
    const par = byName[p.parent];
    if (!par || !frameOf(par) || !frameOf(p)) continue;
    const J = p.joint;
    const at = toNow(par, J.at);
    const Fq = frameOf(par).quaternion;
    // (how long it is drawn: about half the part)
    const L = Math.max(0.05, Math.min(1.5, (p.a ? len(sub(p.b, p.a)) : len(p.box ?? [0.2, 0.2, 0.2])) * 0.5));
    if (J.type === 'hinge') {
      const ax = norm(qrot([0, 0, 0], Fq, J.axis ?? [1, 0, 0]));
      // its arc: the part's rest direction turned about the axis from lower to upper
      const dir0 = p.a ? norm(sub(p.b, p.a)) : p.center ? norm(sub(p.center, J.at)) : [0, -1, 0];
      let d = qrot([0, 0, 0], Fq, dir0);
      d = norm(sub(d, ax.map((x) => x * dot(d, ax))));
      if (!Number.isFinite(d[0]) || len(d) < 1e-6) continue;
      const lo = J.lower ?? -Math.PI, hi = J.upper ?? Math.PI;
      const n = 12;
      let prev = null;
      for (let i = 0; i <= n; i++) {
        const th = lo + ((hi - lo) * i) / n;
        const q = add(at, qrot([0, 0, 0], qaxis([0, 0, 0, 1], ax, th), d), L);
        if (prev) seg(out.joints, prev, q);
        if (i === 0 || i === n) seg(out.joints, at, q);
        prev = q;
      }
      seg(out.joints, add(at, ax, -L * 0.3), add(at, ax, L * 0.3));
    } else {
      const ax = norm(qrot([0, 0, 0], Fq, J.axis ?? [0, 1, 0]));
      const cone = Math.min(Math.PI * 0.95, J.cone ?? Math.PI / 4);
      const c = add(at, ax, L * Math.cos(cone));
      const r = L * Math.sin(cone);
      circle(out.joints, c, ax, r);
      const [u, v] = basis(ax);
      for (const w of [u, v, u.map((x) => -x), v.map((x) => -x)]) seg(out.joints, at, add(c, w, r));
    }
  }
  return out;
}

/** What the ragdoll is, for the workbench's list. */
export function ragdollSummary(spec) {
  const total = spec.parts.reduce((s, p) => s + p.mass, 0) || 1;
  return {
    bodies: spec.parts.length,
    joints: spec.parts.filter((p) => p.parent).length,
    kg: spec.mass,
    parts: spec.parts.map((p) => ({
      name: p.name, bone: p.bone, shape: p.box ? 'box' : p.sphere ? 'sphere' : 'capsule',
      size: p.box ? p.box.map((v) => v * 2) : p.sphere ? [p.sphere * 2] : [p.radius, len(sub(p.b, p.a))],
      kg: (spec.mass * p.mass) / total, parent: p.parent ?? null, joint: p.joint?.type ?? null, drag: p.drag ?? 0,
    })),
  };
}
